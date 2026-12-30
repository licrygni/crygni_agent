from unittest.mock import patch

from src.core.config import get_settings
from src.infra import minin_client
from src.main import app


def test_app_can_load_and_register_routes():
    # 生成接口描述会检查路由和数据模型，无需连接数据库。
    assert "/api/v1/users/me" in app.openapi()["paths"]


def test_bucket_is_created_only_when_missing():
    bucket = get_settings().MINIO_BUCKET_NAME
    # 模拟首次启动和再次启动，不访问真实的存储服务。
    with patch.object(minin_client, "_minio_client") as client:
        client.bucket_exists.side_effect = [False, True]
        minin_client.ensure_bucket_exists()
        client.make_bucket.assert_called_once_with(bucket_name=bucket)

        minin_client.ensure_bucket_exists()
        assert client.bucket_exists.call_count == 2
        client.bucket_exists.assert_called_with(bucket)
        client.make_bucket.assert_called_once()
