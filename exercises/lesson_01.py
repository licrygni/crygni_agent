"""在项目根目录运行 python -m exercises.lesson_01。只需要改 select_chunk_ids。"""

from dataclasses import dataclass

from src.modules.knowledge.access import can_read_document


@dataclass
class Candidate:
    """一段候选资料的编号和它所属文档的角色白名单。"""

    chunk_id: str
    allowed_roles: set[str]


def select_chunk_ids(
    candidates: list[Candidate], user_roles: set[str], top_k: int
) -> list[str]:
    """候选资料已按相关度从高到低排列，按原顺序返回最多 top_k 个可读编号。"""
    # 练习：替换下一行。可以调用 can_read_document，不用自己再写一套权限判断。
    raise NotImplementedError


def run_lesson() -> None:
    employee = {"employee"}
    hr = {"employee", "hr_admin"}
    candidates = [
        Candidate("salary", {"hr_admin", "super_admin"}),
        Candidate("handbook", {"*"}),
        Candidate("leave", {"employee"}),
    ]

    print("示范 | 同一份薪酬表，两种身份")
    for name, roles in [("普通员工", employee), ("HR 管理员", hr)]:
        allowed = can_read_document(roles, candidates[0].allowed_roles)
        print(f"{name}可以阅读吗？{allowed}")

    print("\n练习 | 选出可以交给模型的资料编号")
    cases = [
        ("员工跳过受限资料", candidates, employee, 1, ["handbook"]),
        ("HR 保留最相关的资料", candidates, hr, 1, ["salary"]),
        ("保持顺序且限制数量", candidates, hr, 2, ["salary", "handbook"]),
        ("可读资料不足时只返回已有的", candidates, employee, 5, ["handbook", "leave"]),
        ("没有可读资料", candidates[:1], employee, 1, []),
        ("没有候选资料", [], employee, 1, []),
        ("数量为零", candidates, hr, 0, []),
        ("数量为负数", candidates, hr, -1, []),
    ]
    for label, items, roles, limit, expected in cases:
        try:
            actual = select_chunk_ids(items, roles, limit)
        except NotImplementedError:
            print("轮到你了。请在 select_chunk_ids 中替换 raise NotImplementedError，再运行一次。")
            return
        if actual != expected:
            raise AssertionError(f"{label} | 期望 {expected}，实际得到 {actual}")
        print(f"通过 | {label}")
    print(f"全部 {len(cases)} 个用例通过。试着解释第一个用例为什么是 handbook。")


if __name__ == "__main__":
    run_lesson()
