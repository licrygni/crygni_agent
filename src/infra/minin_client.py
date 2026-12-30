import io

from loguru import logger
from minio import Minio

from src.core.config import get_settings

settings = get_settings()

_minio_client = Minio(
    settings.MINIO_ENDPOINT,
    access_key=settings.MINIO_ACCESS_KEY,
    secret_key=settings.MINIO_SECRET_KEY,
    secure=settings.MINIO_SECURE,
)


# 暴露 MinIO 客户端实例
def get_minio_client() -> Minio:
    """
    FastAPI Depends 注入用。
    直接返回模块级别的 MinIO 客户端实例，不需要每次创建新实例。
    """
    return _minio_client


def ensure_bucket_exists() -> None:
    """在应用启动时检查存储桶，缺失时创建。"""
    bucket = settings.MINIO_BUCKET_NAME
    if not _minio_client.bucket_exists(bucket):
        _minio_client.make_bucket(bucket_name=bucket)


# 上传文件到 MinIO 桶； 接受文件流和文件名作为参数
def upload_file(object_name: str, data: bytes,
                content_type: str = "application/octet-stream") -> str:
    """
    上传文件到 MinIO 桶。

    :param object_name: 文件名，用于在 MinIO 桶中唯一标识文件。
    :param data: 文件流数据。
    :param content_type: 文件内容类型，默认值为 "application/octet-stream"。
    :return: 文件名
    """

    _minio_client.put_object(bucket_name=settings.MINIO_BUCKET_NAME,
                             object_name=object_name,
                             data=io.BytesIO(data),
                             length=len(data),
                             content_type=content_type)

    return object_name

def download_file(object_name: str) -> bytes:
    """
    从 MinIO 桶下载文件。

    :param object_name: 文件名，用于在 MinIO 桶中唯一标识文件。
    :return: 文件内容
    """

    resp = _minio_client.get_object(bucket_name=settings.MINIO_BUCKET_NAME,
                                    object_name=object_name)

    try:
        return resp.read()
    except Exception as e:
        logger.error(f"下载文件 {object_name} 失败: {e}")
        raise
    finally:
        resp.close() # 关闭响应流
        resp.release_conn()  # 释放连接回连接池

def delete_object(object_name: str) -> None:
    """
    删除 MinIO 桶中的文件。
    :param object_name: 文件名，用于在 MinIO 桶中唯一标识文件。
    :return: None
    """

    _minio_client.remove_object(bucket_name=settings.MINIO_BUCKET_NAME,
                                object_name=object_name)
    logger.info(f"删除文件 {object_name} 成功")
