import pytest

import rate_limit


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    """Each test starts with empty rate-limit counters."""
    rate_limit.reset()
    yield
    rate_limit.reset()
