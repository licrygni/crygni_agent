from src.core.base_schema import PageResult
from src.core.deps import PageParams


def page_result(rows: list, params: PageParams) -> PageResult:
    """适用于首版的小型授权列表。先过滤不可见对象，再分页和计数。"""
    return PageResult(
        items=rows[params.offset : params.offset + params.page_size],
        total=len(rows),
        page=params.page,
        page_size=params.page_size,
    )
