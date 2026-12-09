import os

# ustawienie sekretu jwt pod testy
os.environ["JWT_SECRET"] = "test-secret-only-for-pytest-0123456789"
