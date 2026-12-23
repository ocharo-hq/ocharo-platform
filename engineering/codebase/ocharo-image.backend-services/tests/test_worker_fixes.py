from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
import hashlib
import json
import logging
import os
import re
import struct
import subprocess
import sys

import numpy
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageCms

import model_store
import worker
from worker import Settings, create_app
from test_worker import HEADERS, KEY, clear_overrides, client, mounted, picture

JPEG = {**HEADERS, 'Content-Type': 'image/jpeg'}
ROOT = Path(worker.__file__).parent


def post(processor=lambda image: image.copy(), content=None, headers=HEADERS):
    with client(processor) as app:
        return app.post('/v1/remove-background', headers=headers, content=picture() if content is None else content)


def opened(response):
    assert response.status_code == 200, response.text
    return Image.open(BytesIO(response.content))


def encoded(image, kind, **kwargs):
    output = BytesIO()
    image.save(output, format=kind, **kwargs)
    return output.getvalue()


def multi_picture(**kwargs):
    frames = [Image.new('RGB', (32, 24), color) for color in ['red', 'blue']]
    return encoded(frames[0], 'MPO', save_all=True, append_images=frames[1:], **kwargs)


def request_lines(caplog):
    return [record for record in caplog.records if record.name == 'worker']


# Multi-picture JPEG


def test_multi_picture_jpeg_answers_with_its_first_frame():
    content = multi_picture()
    with Image.open(BytesIO(content)) as probe:
        assert probe.format == 'MPO' and probe.n_frames == 2
    with opened(post(content=content, headers=JPEG)) as result:
        assert result.size == (32, 24)
        red, _, blue, _ = result.getpixel((5, 5))
        assert red > 200 and blue < 60


def test_multi_picture_jpeg_is_turned_upright():
    exif = Image.Exif()
    exif[274] = 6
    with opened(post(content=multi_picture(exif=exif), headers=JPEG)) as result:
        assert result.size == (24, 32)


@pytest.mark.parametrize('content_type', ['image/png', 'image/webp'])
def test_multi_picture_jpeg_is_refused_under_another_type(content_type):
    assert post(content=multi_picture(), headers={**HEADERS, 'Content-Type': content_type}).status_code == 422


def test_animated_webp_stays_refused():
    frames = [Image.new('RGBA', (12, 12), color) for color in ['red', 'blue']]
    content = encoded(frames[0], 'WEBP', save_all=True, append_images=frames[1:], duration=50)
    assert post(content=content, headers={**HEADERS, 'Content-Type': 'image/webp'}).status_code == 422


# Log lines


def test_processing_failure_writes_one_line_with_the_request_id(caplog):
    def broken(_):
        raise RuntimeError('inference ran out of memory')

    caplog.set_level(logging.INFO, logger='worker')
    response = post(broken)
    assert response.status_code == 503
    [record] = request_lines(caplog)
    assert record.levelno == logging.ERROR and record.exc_info[0] is RuntimeError
    assert record.fields['requestId'] == response.json()['requestId']
    assert record.fields['status'] == 503 and record.fields['durationMs'] >= 0


def test_refused_input_writes_one_warning_with_the_reason(caplog):
    caplog.set_level(logging.INFO, logger='worker')
    response = post(content=b'private-image-bytes')
    assert response.status_code == 422
    [record] = request_lines(caplog)
    assert record.levelno == logging.WARNING and record.exc_info is None
    assert record.fields['reason'] == 'The image could not be decoded (UnidentifiedImageError).'
    assert record.fields['requestId'] == response.json()['requestId']
    assert 'private-image-bytes' not in json.dumps(record.fields)


def test_a_removal_logs_its_duration_and_sizes_only(caplog):
    caplog.set_level(logging.INFO, logger='worker')
    content = picture()
    response = post(content=content)
    [record] = request_lines(caplog)
    assert record.getMessage() == 'removal_completed' and record.levelno == logging.INFO
    assert set(record.fields) == {'requestId', 'durationMs', 'status', 'inputBytes', 'outputBytes'}
    assert record.fields['inputBytes'] == len(content) and record.fields['outputBytes'] == len(response.content)


def test_the_served_worker_writes_one_json_object_per_line(capsys, monkeypatch):
    level = worker.logger.level
    monkeypatch.setattr(worker.logger, 'handlers', [])
    monkeypatch.setattr(worker.logger, 'propagate', True)
    try:
        worker.configure_logging()
        worker.logger.info('removal_completed', extra={'fields': {'requestId': 'abc', 'durationMs': 4}})
        line = json.loads(capsys.readouterr().err)
    finally:
        worker.logger.setLevel(level)
    assert line == {'level': 'info', 'event': 'removal_completed', 'requestId': 'abc', 'durationMs': 4}


# The worker's own faults


@pytest.mark.parametrize('error', [ValueError('mask size'), OSError('disk'), worker.ProcessingFailed('size')])
def test_a_worker_fault_is_not_blamed_on_the_photo(error):
    def failing(_):
        raise error

    response = post(failing)
    assert response.status_code == 503
    assert 'image is invalid' not in response.json()['detail']


def test_output_over_the_cap_is_a_processing_failure(monkeypatch):
    monkeypatch.setattr(worker, 'MAX_OUTPUT_BYTES', 10)
    assert post().status_code == 503


# A model that cannot load


def test_a_model_that_cannot_load_fails_startup():
    def missing(_):
        raise ValueError('missing weights')

    with pytest.raises(ValueError, match='missing weights'):
        with TestClient(create_app(Settings(KEY, Path('/unused')), missing)):
            pass


def test_the_worker_process_exits_when_its_model_is_missing(tmp_path):
    environment = {**os.environ, 'IMAGE_WORKER_KEY': KEY, 'IMAGE_WORKER_MODEL_DIRECTORY': str(tmp_path),
                   'IMAGE_WORKER_SETTINGS_FILE': str(tmp_path / 'absent.json')}
    environment.pop('IMAGE_WORKER_KEY_FILE', None)
    run = subprocess.run(
        [sys.executable, '-m', 'uvicorn', 'worker:from_environment', '--factory', '--port', '0'],
        cwd=ROOT, env=environment, capture_output=True, text=True, timeout=60)
    assert run.returncode != 0
    assert 'Provision the pinned U-2-Net model' in run.stderr


# Colour profile


def display_p3_profile() -> bytes:
    """sRGB's profile with Display P3's colorants; the two share one tone curve."""
    data = bytearray(ImageCms.ImageCmsProfile(ImageCms.createProfile('sRGB')).tobytes())
    colorants = {b'rXYZ': (0.5151, 0.2412, -0.0011), b'gXYZ': (0.2920, 0.6922, 0.0419), b'bXYZ': (0.1571, 0.0666, 0.7841)}
    for index in range(struct.unpack_from('>I', data, 128)[0]):
        signature, offset, _ = struct.unpack_from('>4sII', data, 132 + index * 12)
        if signature in colorants:
            struct.pack_into('>3i', data, offset + 8, *(round(value * 65536) for value in colorants[signature]))
    return bytes(data)


@pytest.mark.parametrize('mode,alpha', [('RGB', 255), ('RGBA', 128)])
def test_a_wide_gamut_photo_is_converted_to_srgb(mode, alpha):
    patch = Image.new(mode, (16, 16), (200, 60, 60, alpha)[:len(mode)])
    with opened(post(content=encoded(patch, 'PNG', icc_profile=display_p3_profile()))) as result:
        assert result.getpixel((8, 8)) == pytest.approx((218, 41, 52, alpha), abs=3)
        assert 'icc_profile' not in result.info


def test_an_unusable_colour_profile_leaves_the_pixels_alone():
    patch = Image.new('RGB', (16, 16), (200, 60, 60))
    with opened(post(content=encoded(patch, 'PNG', icc_profile=b'not a profile'))) as result:
        assert result.getpixel((8, 8)) == (200, 60, 60, 255)


# Hidden colour


def test_nothing_of_the_removed_background_survives_under_transparency():
    def erase(image):
        result = image.copy()
        result.putalpha(0)
        return result

    with opened(post(erase)) as result:
        assert result.getextrema() == ((0, 0), (0, 0), (0, 0), (0, 0))


def test_every_visible_pixel_keeps_its_colour():
    def fade(image):
        result = image.copy()
        result.putalpha(1)
        return result

    with opened(post(fade)) as result:
        assert result.getextrema() == ((35, 35), (65, 65), (95, 95), (1, 1))


# Encoding and the output cap


def test_the_result_is_encoded_fast_and_without_a_second_pixel_copy(monkeypatch):
    content = picture()
    monkeypatch.setattr(Image, 'frombytes', lambda *args, **kwargs: pytest.fail('copied the pixels'))
    response = post(content=content)
    assert response.status_code == 200
    # The top two bits of the zlib header's second byte name the level band: 1 is levels 2 to 5.
    assert response.content[response.content.index(b'IDAT') + 5] >> 6 == 1


def test_a_result_over_the_cap_is_encoded_smaller_before_it_is_refused(monkeypatch):
    ramp = numpy.add.outer(numpy.arange(400), numpy.arange(600)) // 4
    noise = numpy.random.default_rng(3).integers(0, 4, (400, 600))
    photo = Image.fromarray(numpy.dstack([ramp + noise] * 3).astype(numpy.uint8)).convert('RGBA')
    fast, smaller = (len(encoded(photo, 'PNG', compress_level=level)) for level in worker.PNG_LEVELS)
    assert smaller < fast
    monkeypatch.setattr(worker, 'MAX_OUTPUT_BYTES', (fast + smaller) // 2)
    response = post(content=encoded(photo, 'PNG'))
    with opened(response) as result:
        assert len(response.content) <= (fast + smaller) // 2
        assert result.tobytes() == photo.tobytes()


# Settings and model pin


def test_only_the_target_file_is_read_from_the_mount(tmp_path, monkeypatch):
    clear_overrides(monkeypatch)
    monkeypatch.setattr(worker, 'SETTINGS_DIRECTORY', tmp_path)
    mounted(tmp_path, 'appsettings.Local.json')
    with pytest.raises(ValueError, match='private worker key'):
        Settings.environment()


def test_the_model_is_pinned_by_sha256(tmp_path, monkeypatch):
    assert re.fullmatch('[0-9a-f]{64}', model_store.MODEL_SHA256)
    model = tmp_path / 'u2net.onnx'
    model.write_bytes(b'weights')
    monkeypatch.setattr(model_store, 'MODEL_SHA256', hashlib.sha256(b'weights').hexdigest())
    assert model_store.verified_model(tmp_path) == model
    model.write_bytes(b'tampered')
    with pytest.raises(ValueError, match='checksum'):
        model_store.verified_model(tmp_path)


def test_provisioning_keeps_nothing_with_another_digest(tmp_path, monkeypatch):
    monkeypatch.setattr(model_store.urllib.request, 'urlopen', lambda *args, **kwargs: BytesIO(b'other weights'))
    with pytest.raises(ValueError, match='checksum mismatch'):
        model_store.provision(tmp_path)
    assert list(tmp_path.iterdir()) == []


# U-2-Net without rembg


class FakeSession:
    """Stands in for the ONNX session: records the tensor and answers with one mask."""

    def __init__(self, mask):
        self.mask = mask.astype(numpy.float32)[numpy.newaxis, numpy.newaxis]
        self.tensor = None

    def get_inputs(self):
        return [SimpleNamespace(name='input.1')]

    def run(self, outputs, feed):
        self.tensor = feed['input.1']
        return [self.mask]


def right_half(low=0.0, high=1.0):
    mask = numpy.full((320, 320), low)
    mask[:, 160:] = high
    return mask


def test_the_model_reads_a_normalized_square():
    session = FakeSession(right_half())
    mask = worker.predict_mask(session, Image.new('RGB', (64, 48), (255, 0, 0)))
    assert session.tensor.shape == (1, 3, 320, 320) and session.tensor.dtype == numpy.float32
    assert session.tensor[0, :, 7, 9] == pytest.approx(
        [(1 - 0.485) / 0.229, -0.456 / 0.224, -0.406 / 0.225], abs=1e-5)
    assert mask.mode == 'L' and mask.size == (64, 48)
    assert mask.getpixel((0, 0)) == 0 and mask.getpixel((63, 0)) == 255


def test_the_model_output_is_stretched_to_the_full_range():
    mask = worker.predict_mask(FakeSession(right_half(0.2, 0.7)), Image.new('RGB', (320, 320)))
    assert mask.getextrema() == (0, 255)


def test_a_flat_model_output_is_a_processing_failure():
    with pytest.raises(worker.ProcessingFailed):
        worker.predict_mask(FakeSession(numpy.zeros((320, 320))), Image.new('RGB', (8, 8)))


def test_removal_never_makes_a_transparent_pixel_opaque(monkeypatch):
    monkeypatch.setattr(worker, 'verified_model', lambda _: Path('model.onnx'))
    monkeypatch.setattr('onnxruntime.InferenceSession', lambda *args, **kwargs: FakeSession(right_half()))
    process = worker.load_processor(Settings(KEY, Path('/unused')))
    image = Image.new('RGBA', (320, 320), (10, 20, 30, 128))
    image.paste((10, 20, 30, 0), (310, 0, 320, 320))
    result = process(image)
    assert result.getpixel((0, 0))[3] == 0
    assert result.getpixel((300, 0))[3] == 128
    assert result.getpixel((315, 0))[3] == 0


def test_the_install_set_locks_every_requirement_and_has_no_rembg():
    direct = [line.split('==') for line in (ROOT / 'requirements.txt').read_text().split()]
    lock = (ROOT / 'requirements.lock').read_text()
    assert 'rembg' not in lock
    for name, version in direct:
        assert re.search(rf'^{name.lower()}=={re.escape(version)} \\\n    --hash=sha256:', lock, re.MULTILINE), name
