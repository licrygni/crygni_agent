from src.modules.knowledge.access import can_read_document


def test_employee_cannot_read_salary_document():
    assert not can_read_document({"employee"}, {"hr_admin", "super_admin"})


def test_one_matching_role_is_enough():
    assert can_read_document({"employee", "hr_admin"}, {"hr_admin", "super_admin"})


def test_signed_in_user_without_roles_can_read_public_document():
    assert can_read_document(set(), {"*"})


def test_empty_allowlist_grants_nobody_access():
    assert not can_read_document({"hr_admin"}, set())


def test_admin_needs_an_explicit_grant_for_restricted_document():
    assert not can_read_document({"super_admin"}, {"hr_admin"})
