import pytest

from app.models import DemoUser
from app.portal import current_user
from main import app


@pytest.fixture(autouse=True)
def authenticate_api_tests():
    previous_override = app.dependency_overrides.get(current_user)
    app.dependency_overrides[current_user] = lambda: DemoUser(
        id=1,
        username="institution1",
        password_hash="",
        role="institution",
        institution_id=42,
    )
    yield
    if previous_override is None:
        app.dependency_overrides.pop(current_user, None)
    else:
        app.dependency_overrides[current_user] = previous_override
