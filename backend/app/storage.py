from functools import lru_cache

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.config import Settings, get_settings

_BUCKET_MISSING_CODES = ("404", "NoSuchBucket", "NotFound")


class Storage:
    """Object storage over the S3 API (RustFS in development, S3 in production)."""

    def __init__(self, settings: Settings) -> None:
        self.bucket = settings.s3_bucket
        kwargs: dict = {"region_name": settings.s3_region}
        if settings.s3_endpoint_url:
            kwargs["endpoint_url"] = settings.s3_endpoint_url
            kwargs["aws_access_key_id"] = settings.s3_access_key
            kwargs["aws_secret_access_key"] = settings.s3_secret_key
            kwargs["config"] = Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
            )
        self.client = boto3.client("s3", **kwargs)
        # Presigned links are opened by the browser, so they must be signed for an
        # address the browser can reach (the Docker-internal name is not one).
        if settings.s3_endpoint_url and settings.s3_public_endpoint_url:
            public_kwargs = {**kwargs, "endpoint_url": settings.s3_public_endpoint_url}
            self._presign_client = boto3.client("s3", **public_kwargs)
        else:
            self._presign_client = self.client

    def ensure_bucket(self) -> None:
        try:
            self.client.head_bucket(Bucket=self.bucket)
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in _BUCKET_MISSING_CODES:
                self.client.create_bucket(Bucket=self.bucket)
            else:
                raise

    def ping(self) -> None:
        self.client.head_bucket(Bucket=self.bucket)

    def put_bytes(
        self, key: str, data: bytes, content_type: str = "application/octet-stream"
    ) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get_bytes(self, key: str) -> bytes:
        response = self.client.get_object(Bucket=self.bucket, Key=key)
        return response["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def presign_get(self, key: str, expires_in: int = 900) -> str:
        return self._presign_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_in,
        )


@lru_cache
def get_storage() -> Storage:
    return Storage(get_settings())
