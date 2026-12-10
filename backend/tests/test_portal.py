from app.portal import (
    _hash_password,
    _verify_password,
    category_for_filename,
)


def test_demo_password_hash_verifies_only_the_original_password() -> None:
    password_hash = _hash_password("demo-password")

    assert _verify_password("demo-password", password_hash)
    assert not _verify_password("wrong-password", password_hash)


def test_document_category_uses_filename_and_falls_back_to_supporting() -> None:
    assert category_for_filename("land_building_records.pdf") == "land_certificate"
    assert category_for_filename("miscellaneous.pdf") == "supporting_document"
