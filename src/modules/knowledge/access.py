def can_read_document(user_roles: set[str], allowed_roles: set[str]) -> bool:
    """判断已登录用户的角色是否符合文档的访问规则。

    user_roles 来自后端查询到的用户角色，allowed_roles 来自文档。
    "*" 表示对所有已登录用户开放，空白名单表示不开放。
    """
    if "*" in allowed_roles:
        return True

    # 只要有一个共同角色就允许访问。例如员工兼任 HR 时，交集是 {"hr_admin"}。
    shared_roles = user_roles & allowed_roles
    return bool(shared_roles)


def can_read_policy(role_ids: set[int], policy: dict) -> bool:
    """数据库中的策略只使用角色 ID，缺失或非法策略默认拒绝。"""
    if not isinstance(policy, dict) or not isinstance(policy.get("role_ids"), list):
        return False
    if policy.get("visibility") == "public" and not policy["role_ids"]:
        return True
    return policy.get("visibility") == "restricted" and bool(
        role_ids.intersection(policy.get("role_ids", []))
    )
