from io import BytesIO
import logging
import struct

import numpy
import pytest
from PIL import Image, ImageOps

import worker
from test_worker import picture
from test_worker_fixes import JPEG, encoded, opened, post, request_lines

# Encoding time


def test_a_result_over_the_cap_never_costs_the_slowest_level(monkeypatch):
    levels = []
    save = Image.Image.save

    def recording(image, output, **options):
        levels.append(options.get('compress_level'))
        save(image, output, **options)

    content = picture()
    monkeypatch.setattr(worker, 'MAX_OUTPUT_BYTES', 10)
    monkeypatch.setattr(Image.Image, 'save', recording)
    assert post(content=content).status_code == 503
    assert levels == [3, 6]


# EXIF orientation

BYTE, ASCII, SHORT, LONG = 1, 2, 3, 4
ROTATED = (274, SHORT, 1, struct.pack('<I', 6))


def exif_block(*entries):
    """A little-endian EXIF block of one directory; an entry is (tag, type, count, four value bytes)."""
    body = b''.join(struct.pack('<HHI4s', *entry) for entry in sorted(entries))
    return b'Exif\x00\x00II*\x00' + struct.pack('<IH', 8, len(entries)) + body + bytes(4)


@pytest.mark.parametrize('mistyped', [
    pytest.param((282, ASCII, 4, b'abc\x00'), id='XResolution-as-text'),
    pytest.param((258, LONG, 1, struct.pack('<I', 70_000)), id='BitsPerSample-as-long'),
    pytest.param((256, BYTE, 1, b'\x1e\x00\x00\x00'), id='ImageWidth-as-byte'),
])
def test_a_mistyped_exif_tag_does_not_stop_the_rotation(mistyped):
    content = picture('RGB', (30, 15), 'JPEG', exif=exif_block(mistyped, ROTATED))
    with opened(post(content=content, headers=JPEG)) as result:
        assert result.size == (15, 30)


@pytest.mark.parametrize('orientation', range(1, 9))
def test_every_orientation_turns_the_photo_upright(orientation):
    ramp = Image.fromarray(numpy.arange(24, dtype=numpy.uint8).reshape(4, 6) * 10)
    exif = Image.Exif()
    exif[274] = orientation
    content = encoded(ramp, 'PNG', exif=exif)
    with Image.open(BytesIO(content)) as source:
        expected = ImageOps.exif_transpose(source).convert('RGBA')
    with opened(post(content=content)) as result:
        assert result.size == expected.size and result.tobytes() == expected.tobytes()


# Failures while decoding


@pytest.mark.parametrize('error', [TypeError, AttributeError, KeyError, struct.error, RuntimeError])
def test_any_failure_while_decoding_refuses_the_photo(monkeypatch, caplog, error):
    def broken(_):
        raise error('private-image-bytes')

    monkeypatch.setattr(worker, 'to_srgb', broken)
    caplog.set_level(logging.INFO, logger='worker')
    response = post()
    assert response.status_code == 422
    [record] = request_lines(caplog)
    assert record.levelno == logging.WARNING and record.exc_info is None
    assert record.fields['reason'] == f'The image could not be decoded ({error.__name__}).'


# Grey wider than 8 bits


def grey16(samples, **options):
    return encoded(Image.fromarray(numpy.array(samples, dtype=numpy.uint16)), 'PNG', **options)


def test_a_16_bit_mid_grey_stays_mid_grey():
    content = grey16(numpy.full((8, 8), 0x8000))
    with Image.open(BytesIO(content)) as probe:
        assert probe.mode == 'I;16'
    with opened(post(content=content)) as result:
        assert result.getpixel((4, 4)) == (128, 128, 128, 255)


def test_a_16_bit_gradient_keeps_its_steps():
    with opened(post(content=grey16([[0, 0x4000, 0x8000, 0xC000, 0xFFFF]]))) as result:
        assert [result.getpixel((x, 0)) for x in range(5)] == [(v, v, v, 255) for v in (0, 64, 128, 192, 255)]


def test_only_the_16_bit_grey_marked_transparent_is_transparent():
    content = grey16([[0x8000, 0x8001, 0xFFFF]], transparency=0x8000)
    with opened(post(content=content)) as result:
        assert [result.getpixel((x, 0))[3] for x in range(3)] == [0, 255, 255]
        assert result.getpixel((1, 0)) == (128, 128, 128, 255)


def test_a_rotated_16_bit_photo_is_turned_and_scaled():
    exif = Image.Exif()
    exif[274] = 6
    with opened(post(content=grey16(numpy.full((4, 6), 0x8000), exif=exif))) as result:
        assert result.size == (4, 6) and result.getpixel((1, 1)) == (128, 128, 128, 255)


@pytest.mark.parametrize('image', [
    pytest.param(Image.frombytes('I;16', (2, 1), struct.pack('<2H', 0x8000, 0xFFFF)), id='I;16'),
    pytest.param(Image.frombytes('I;16B', (2, 1), struct.pack('>2H', 0x8000, 0xFFFF)), id='I;16B'),
    pytest.param(Image.fromarray(numpy.array([[0x8000, 0xFFFF]], dtype=numpy.int32)), id='I'),
])
def test_16_bit_samples_scale_to_8_bits(image):
    image.info['icc_profile'] = b'grey profile'
    grey = worker.eight_bit(image)
    assert grey.mode == 'L' and grey.tobytes() == bytes([128, 255])
    assert grey.info['icc_profile'] == b'grey profile'


@pytest.mark.parametrize('samples', [
    pytest.param(numpy.array([[0.5]], dtype=numpy.float32), id='F'),
    pytest.param(numpy.array([[-1, 5]], dtype=numpy.int32), id='I-below-zero'),
    pytest.param(numpy.array([[0, 65_536]], dtype=numpy.int32), id='I-over-16-bits'),
])
def test_a_grey_range_that_cannot_be_scaled_is_refused(monkeypatch, caplog, samples):
    # No accepted format opens as `I` or `F` with the pinned Pillow, so the decoder is stood in for.
    image = Image.fromarray(samples)
    image.format = 'PNG'
    content = picture()
    caplog.set_level(logging.INFO, logger='worker')
    with monkeypatch.context() as patched:
        patched.setattr(worker.Image, 'open', lambda _: image)
        response = post(content=content)
    assert response.status_code == 422
    [record] = request_lines(caplog)
    assert record.fields['reason'] == "The image's greyscale range cannot be scaled to 8 bits."
