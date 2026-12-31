"""V3 isolated retrieval experiments and permissions."""

import sqlalchemy as sa

from alembic import op

revision = "7505bc3e1194"
down_revision = "4be0dc1a920e"
branch_labels = None
depends_on = None


def common():
    return [
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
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
    ]


def link(name, table):
    return sa.Column(
        name, sa.BigInteger(), sa.ForeignKey(table + ".id", ondelete="CASCADE"), nullable=False
    )


def upgrade():
    op.add_column(
        "knowledge_bases",
        sa.Column("evaluation_only", sa.Boolean(), nullable=False, server_default="0"),
    )
    op.create_table(
        "evaluation_datasets",
        *common(),
        sa.Column("owner_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        link("kb_id", "knowledge_bases"),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("case_count", sa.Integer(), nullable=False),
        sa.UniqueConstraint("owner_id", "name"),
    )
    op.create_table(
        "evaluation_cases",
        *common(),
        link("dataset_id", "evaluation_datasets"),
        sa.Column("spec", sa.JSON(), nullable=False),
    )
    op.create_table(
        "evaluation_runs",
        *common(),
        link("dataset_id", "evaluation_datasets"),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("group_key", sa.String(64), nullable=False),
        sa.Column("snapshot", sa.JSON(), nullable=False),
        sa.Column("config", sa.JSON(), nullable=False),
        sa.Column("state", sa.String(16), nullable=False),
        *[
            sa.Column(key, sa.Integer(), nullable=False)
            for key in ("total", "finished", "failed", "violations")
        ],
        sa.Column("metrics", sa.JSON(), nullable=False),
        sa.Column("error", sa.String(200)),
    )
    for table, column in (
        ("evaluation_cases", "dataset_id"),
        ("evaluation_runs", "dataset_id"),
        ("evaluation_runs", "state"),
    ):
        op.create_index(f"ix_{table}_{column}", table, [column])
    op.create_table(
        "evaluation_results",
        *common(),
        link("run_id", "evaluation_runs"),
        link("case_id", "evaluation_cases"),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("hit", sa.Boolean()),
        sa.Column("violation", sa.Boolean()),
        sa.Column("elapsed_ms", sa.Integer(), nullable=False),
        sa.Column("detail", sa.JSON(), nullable=False),
        sa.UniqueConstraint("run_id", "case_id"),
    )
    op.execute("""INSERT INTO permissions (code, name)
        SELECT 'evaluation:manage', '管理检索评测' WHERE NOT EXISTS
        (SELECT 1 FROM permissions WHERE code='evaluation:manage')""")
    op.execute("""INSERT INTO role_permissions (role_id, permission_id)
        SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='evaluation:manage'
        WHERE r.code='super_admin' AND NOT EXISTS
        (SELECT 1 FROM role_permissions m WHERE m.role_id=r.id AND m.permission_id=p.id)""")


def downgrade():
    for table in (
        "evaluation_results",
        "evaluation_runs",
        "evaluation_cases",
        "evaluation_datasets",
    ):
        op.drop_table(table)
    op.drop_column("knowledge_bases", "evaluation_only")
    # 已有授权可能来自管理员，不删除其他角色或管理员维护的权限。
