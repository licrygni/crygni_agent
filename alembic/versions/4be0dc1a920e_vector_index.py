"""Independent keyword readiness and immutable Milvus generations."""

import sqlalchemy as sa
from alembic import op

revision = "4be0dc1a920e"
down_revision = "f81b7fcce816"
branch_labels = None
depends_on = None

FIELDS = [
    sa.Column("embedding_model_id", sa.Integer()),
    sa.Column("embedding_space", sa.String(64)),
    sa.Column("active_model_id", sa.Integer()),
    sa.Column("active_space", sa.String(64)),
    sa.Column("active_index", sa.String(40)),
    sa.Column("index_kind", sa.String(16)),
    sa.Column("build_id", sa.String(40)),
    sa.Column("vector_status", sa.String(16), nullable=False, server_default="off"),
    sa.Column("vector_done", sa.Integer(), nullable=False, server_default="0"),
    sa.Column("vector_total", sa.Integer(), nullable=False, server_default="0"),
    sa.Column("vector_error", sa.String(200)),
]


def upgrade():
    for field in FIELDS:
        op.add_column("knowledge_bases", field)
    op.add_column("knowledge_documents", sa.Column("vector_version", sa.String(40)))
    op.add_column("agent_versions", sa.Column("embedding_space", sa.String(64)))
    op.create_table(
        "vector_cleanup",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("collection", sa.String(40), nullable=False),
        sa.Column("document_id", sa.BigInteger()),
        sa.Column(
            "created_at",
            sa.DateTime(),
            server_default=sa.func.now(),
            nullable=False,
            comment="创建时间",
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(),
            server_default=sa.func.now(),
            nullable=False,
            comment="更新时间",
        ),
    )


def downgrade():
    op.drop_table("vector_cleanup")
    op.drop_column("agent_versions", "embedding_space")
    op.drop_column("knowledge_documents", "vector_version")
    for field in reversed(FIELDS):
        op.drop_column("knowledge_bases", field.name)
