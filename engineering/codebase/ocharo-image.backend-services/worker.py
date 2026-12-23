"""Private, bounded background removal. No URLs, persisted uploads, or runtime downloads."""
from contextlib import asynccontextmanager
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from threading import BoundedSemaphore
from typing import Callable
import hmac
import json
import logging
import os
import time
import warnings
from http import HTTPStatus
from uuid import uuid4

import numpy
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.requests import ClientDisconnect
from fastapi.responses import JSONResponse, Response
from PIL import ExifTags, Image, ImageChops, ImageCms
from starlette.concurrency import run_in_threadpool

from model_store import MODEL_NAME, verified_model

MAX_INPUT_BYTES = 20 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_DIMENSION = 8192
MAX_OUTPUT_BYTES = 20 * 1024 * 1024
ALLOWED = {"image/png": "PNG", "image/jpeg": "JPEG", "image/webp": "WEBP"}
# The fast level, then a smaller one for a result over the output cap; level 9 outlasts the caller's time limit.
PNG_LEVELS = (3, 6)
# The turn that stands each EXIF orientation upright; any other value leaves the picture as stored.
ORIENTATION_TRANSPOSES = {
    2: Image.Transpose.FLIP_LEFT_RIGHT,
    3: Image.Transpose.ROTATE_180,
    4: Image.Transpose.FLIP_TOP_BOTTOM,
    5: Image.Transpose.TRANSPOSE,
    6: Image.Transpose.ROTATE_270,
    7: Image.Transpose.TRANSVERSE,
    8: Image.Transpose.ROTATE_90,
}
# U-2-Net reads a square of this side, normalized by the ImageNet channel means and deviations.
MODEL_INPUT_SIZE = (320, 320)
MODEL_MEAN = (0.485, 0.456, 0.406)
MODEL_DEVIATION = (0.229, 0.224, 0.225)
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
SETTINGS_DIRECTORY = Path("/app")
TARGET_SETTINGS = "appsettings.Target.json"
logger = logging.getLogger(__name__)


class InputRefused(Exception):
    """The caller's image cannot be processed: the request answers 422."""


class ProcessingFailed(Exception):
    """The worker produced no usable result from an accepted image: the request answers 503."""


class JsonLineFormatter(logging.Formatter):
    """One JSON object per line: the level, the event and the record's fields."""

    def format(self, record: logging.LogRecord) -> str:
        line = {"level": record.levelname.lower(), "event": record.getMessage(), **getattr(record, "fields", {})}
        if record.exc_info:
            line["exception"] = self.formatException(record.exc_info)
        return json.dumps(line)


def configure_logging() -> None:
    """Sends the worker's own lines to stderr; uvicorn configures only its own loggers."""
    handler = logging.StreamHandler()
    handler.setFormatter(JsonLineFormatter())
    logger.handlers = [handler]
    logger.setLevel(logging.INFO)
    logger.propagate = False


def log_request(level: int, event: str, request: Request, *, failure: BaseException | None = None, **fields) -> None:
    """One structured line about a request: its identifier and duration, never image data."""
    started = getattr(request.state, "started", None)
    logger.log(level, event, exc_info=failure, extra={"fields": {
        "requestId": getattr(request.state, "request_id", None),
        "durationMs": None if started is None else round((time.monotonic() - started) * 1000),
        **fields}})


def settings_file() -> Path:
    """The deployed target's mounted settings: an explicit path, else the target file."""
    configured = os.environ.get("IMAGE_WORKER_SETTINGS_FILE")
    return Path(configured) if configured else SETTINGS_DIRECTORY / TARGET_SETTINGS


@dataclass(frozen=True)
class Settings:
    key: str
    model_directory: Path

    @classmethod
    def environment(cls):
        source = settings_file()
        config = json.loads(source.read_text()) if source.exists() else {}
        section = config.get("ImageWorker", {}) if isinstance(config, dict) else {}
        if not isinstance(section, dict):
            raise ValueError("ImageWorker settings must be an object.")
        key_file = os.environ.get("IMAGE_WORKER_KEY_FILE")
        key = Path(key_file).read_text().strip() if key_file else os.environ.get("IMAGE_WORKER_KEY", section.get("Key", ""))
        if not isinstance(key, str) or len(key) < 32:
            raise ValueError("Configure a private worker key of at least 32 characters.")
        return cls(key, Path(os.environ.get("IMAGE_WORKER_MODEL_DIRECTORY", section.get("ModelDirectory", "/models"))))


def predict_mask(session, image: Image.Image) -> Image.Image:
    """U-2-Net's foreground mask of an image, at the image's own size."""
    scaled = numpy.asarray(image.convert("RGB").resize(MODEL_INPUT_SIZE, Image.Resampling.LANCZOS))
    pixels = (scaled / max(scaled.max(), 1e-6) - MODEL_MEAN) / MODEL_DEVIATION
    tensor = pixels.transpose((2, 0, 1))[numpy.newaxis].astype(numpy.float32)
    prediction = session.run(None, {session.get_inputs()[0].name: tensor})[0][0, 0]
    low, high = prediction.min(), prediction.max()
    if not high > low:
        raise ProcessingFailed("The model output is flat.")
    mask = ((prediction - low) / (high - low)).clip(0, 1) * 255
    return Image.fromarray(mask.astype("uint8")).resize(image.size, Image.Resampling.LANCZOS)


def load_processor(settings: Settings) -> Callable[[Image.Image], Image.Image]:
    path = verified_model(settings.model_directory)
    import onnxruntime
    onnxruntime.disable_telemetry_events()
    onnxruntime.set_default_logger_severity(3)
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = onnxruntime.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])

    def process(image: Image.Image) -> Image.Image:
        mask = predict_mask(session, image)
        result = image.convert("RGBA")
        # Removal must never make formerly transparent pixels opaque.
        result.putalpha(ImageChops.multiply(mask, result.getchannel("A")))
        return result

    return process


def to_srgb(image: Image.Image) -> Image.Image:
    """The image as sRGB RGBA; an unusable colour profile leaves the pixel values as they are."""
    profile = image.info.get("icc_profile")
    if not profile:
        return image.convert("RGBA")
    # A transform reads grey, CMYK or RGB samples; every other mode carries RGB values.
    mode = {"L": "L", "LA": "L", "CMYK": "CMYK"}.get(image.mode, "RGB")
    try:
        converted = ImageCms.profileToProfile(
            image if image.mode == mode else image.convert(mode),
            ImageCms.ImageCmsProfile(BytesIO(profile)), ImageCms.createProfile("sRGB"), outputMode="RGB")
    except (ImageCms.PyCMSError, OSError):
        return image.convert("RGBA")
    if not image.has_transparency_data:
        return converted.convert("RGBA")
    converted.putalpha(image.convert("RGBA").getchannel("A"))
    return converted


def upright(image: Image.Image) -> Image.Image:
    """The image turned as its EXIF orientation says, with the EXIF block left unwritten."""
    method = ORIENTATION_TRANSPOSES.get(image.getexif().get(ExifTags.Base.Orientation))
    return image if method is None else image.transpose(method)


def eight_bit(image: Image.Image) -> Image.Image:
    """Grey wider than 8 bits, scaled to 8: `I` holds 16-bit samples, and `F` has no known white."""
    if image.mode != "F" and not image.mode.startswith("I"):
        return image
    samples = numpy.asarray(image)
    if image.mode == "F" or samples.min() < 0 or samples.max() > 0xFFFF:
        raise InputRefused("The image's greyscale range cannot be scaled to 8 bits.")
    grey = Image.fromarray((samples >> 8).astype(numpy.uint8))
    # The transparent grey is matched before scaling, which would merge it with its neighbours.
    transparent = image.info.get("transparency")
    if transparent is not None:
        grey.putalpha(Image.fromarray(samples != transparent))
    if "icc_profile" in image.info:
        grey.info["icc_profile"] = image.info["icc_profile"]
    return grey


def decode(content: bytes, content_type: str) -> Image.Image:
    if not content or len(content) > MAX_INPUT_BYTES:
        raise InputRefused("Provide an image up to 20 MiB.")
    expected = ALLOWED.get(content_type)
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content)) as source:
                # A phone's multi-picture JPEG opens as MPO; its first frame is the photo.
                multi_picture = expected == "JPEG" and source.format == "MPO"
                if not multi_picture and (source.format != expected or getattr(source, "n_frames", 1) != 1):
                    raise InputRefused("Provide one PNG, JPEG, or WebP image.")
                if min(source.size) < 1 or max(source.size) > MAX_DIMENSION or source.width * source.height > MAX_PIXELS:
                    raise InputRefused("Image must fit within 8192 pixels per side and 20 megapixels.")
                source.load()
                return to_srgb(eight_bit(upright(source)))
    except InputRefused:
        raise
    except Exception as error:
        # The library's message can quote bytes of the file, so only its type travels on.
        raise InputRefused(f"The image could not be decoded ({type(error).__name__}).") from error


def encode(image: Image.Image) -> bytes:
    """The result as PNG with no source metadata and no colour left under a transparent pixel."""
    image.info.clear()
    image.paste((0, 0, 0, 0), mask=image.getchannel("A").point(lambda alpha: 0 if alpha else 255))
    for level in PNG_LEVELS:
        output = BytesIO()
        image.save(output, format="PNG", compress_level=level)
        if output.tell() <= MAX_OUTPUT_BYTES:
            return output.getvalue()
    raise ProcessingFailed("Processed image exceeds the output byte limit.")


def render(content: bytes, content_type: str, processor: Callable) -> bytes:
    with decode(content, content_type) as source:
        result = processor(source)
        try:
            if not isinstance(result, Image.Image) or result.size != source.size or result.mode != "RGBA":
                raise ProcessingFailed("Background remover returned an invalid image.")
            return encode(result)
        finally:
            if result is not source:
                result.close()


def problem(request: Request, status: int, detail: str, *, headers=None, extensions=None):
    """One safe HTTP failure contract, including framework failures and correlation."""
    request_id = getattr(request.state, "request_id", None) or uuid4().hex
    body = {"type": "about:blank", "title": HTTPStatus(status).phrase, "status": status,
            "detail": detail, "instance": request.url.path, "requestId": request_id,
            "traceId": request_id, **(extensions or {})}
    response_headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", **(headers or {})}
    if request.method == "HEAD":
        return Response(status_code=status, media_type="application/problem+json", headers=response_headers)
    return JSONResponse(body, status_code=status, media_type="application/problem+json", headers=response_headers)


def create_app(settings: Settings, loader: Callable = load_processor) -> FastAPI:
    gate = BoundedSemaphore(1)

    @asynccontextmanager
    async def lifespan(app):
        # A model that cannot load raises here and stops the process: the image ships it, so the image is broken.
        app.state.processor = await run_in_threadpool(loader, settings)
        yield
        app.state.processor = None

    app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exception: HTTPException):
        return problem(request, exception.status_code, HTTPStatus(exception.status_code).phrase,
                       headers=exception.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exception: RequestValidationError):
        errors = [{"property": ".".join(str(part) for part in item["loc"]),
                   "code": item["type"], "message": "The supplied value is invalid."}
                  for item in exception.errors()]
        return problem(request, 422, "The request is invalid.", extensions={"errors": errors})

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        request.state.request_id = uuid4().hex
        request.state.started = time.monotonic()
        if request.url.path != "/health/live":
            supplied = request.headers.get("x-image-worker-key", "")
            if not supplied or not hmac.compare_digest(supplied.encode(), settings.key.encode()):
                return problem(request, 401, "Worker authentication required.", headers={"WWW-Authenticate": "ImageWorker"})
        try:
            response = await call_next(request)
        except ClientDisconnect:
            raise
        except Exception as failure:
            log_request(logging.ERROR, "request_failed", request, failure=failure, status=500)
            return problem(request, 500, "The request could not be completed.")
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/health/live")
    async def live():
        return {"alive": True}

    @app.get("/health/ready")
    async def ready():
        # A served request means the model loaded.
        return {"ready": True, "model": MODEL_NAME, "version": os.environ.get("APP_VERSION") or "dev",
                "commit": os.environ.get("VCS_REF") or None}

    @app.post("/v1/remove-background")
    async def remove_background(request: Request):
        def refused(status: int, detail: str, reason: str, *, level=logging.WARNING, failure=None, headers=None):
            log_request(level, "removal_refused", request, failure=failure, status=status, reason=reason)
            return problem(request, status, detail, headers=headers)

        content_type = request.headers.get("content-type", "").split(";", 1)[0].lower().strip()
        if content_type not in ALLOWED:
            return refused(415, "Provide PNG, JPEG, or WebP bytes.", "unsupported_content_type")
        length = request.headers.get("content-length")
        if length is not None:
            try:
                if not 0 < int(length) <= MAX_INPUT_BYTES:
                    raise ValueError()
            except ValueError:
                return refused(413, "Provide an image up to 20 MiB.", "declared_length_out_of_bounds")
        if not gate.acquire(blocking=False):
            return refused(429, "Background removal is busy. Retry shortly.", "busy", headers={"Retry-After": "2"})
        try:
            data = bytearray()
            async for chunk in request.stream():
                if len(data) + len(chunk) > MAX_INPUT_BYTES:
                    return refused(413, "Provide an image up to 20 MiB.", "body_too_large")
                data.extend(chunk)
            output = await run_in_threadpool(render, bytes(data), content_type, app.state.processor)
            log_request(logging.INFO, "removal_completed", request, status=200,
                        inputBytes=len(data), outputBytes=len(output))
            return Response(output, media_type="image/png", headers={"X-Image-Model": MODEL_NAME})
        except ClientDisconnect:
            raise
        except InputRefused as refusal:
            return refused(422, "The image is invalid or exceeds processing limits.", str(refusal))
        except Exception as failure:
            return refused(503, "Background removal failed. The original image is unchanged.", "processing_failed",
                           level=logging.ERROR, failure=failure)
        finally:
            gate.release()

    return app


def from_environment():
    configure_logging()
    return create_app(Settings.environment())
