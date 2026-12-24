# Releasing Leadmark

Leadmark is published to PyPI as a Python command-line application. The `publish` GitHub Actions workflow builds and validates the package; PyPI Trusted Publishing authenticates uploads using GitHub's OIDC identity, so no PyPI API token is stored in GitHub.

## One-time setup

1. Confirm that the normalized project name `leadmark` is still available on PyPI immediately before the first upload.
2. Create a PyPI account with two-factor authentication enabled.
3. In GitHub repository settings, create a `pypi` environment. Require an approval for production publishing if appropriate for the maintainers.
4. Configure a PyPI Trusted Publisher for owner `erdcpatel`, repository `leadmark`, workflow `.github/workflows/publish.yml`, and environment `pypi`.
5. Configure the equivalent Trusted Publisher on TestPyPI with environment `testpypi` before the first test upload.

## Release checklist

1. Update `CHANGELOG.md` and the version in `backend/leadmark/__init__.py`.
2. Open a pull request. CI builds the frontend, bundles it into the Python package, builds both the wheel and source distribution, checks their metadata, and smoke-tests the installed wheel and served UI.
3. After the change is merged, run **Publish Python distributions** manually from the GitHub Actions tab to publish the current version to TestPyPI. Install and exercise that package before publishing to production. Each TestPyPI upload consumes that version, so use a new version for each candidate.
4. Create and push a matching version tag, for example `v0.1.0`. The workflow verifies that the tag matches `leadmark.__version__`, rebuilds and tests the distributions, then publishes them to PyPI after any `pypi` environment approval.
5. Verify the release on PyPI and install it in a fresh environment with `pipx install leadmark`.

Do not upload files manually with `twine upload`. For production releases, the version tag and `backend/leadmark/__init__.py` version must match exactly.

## Local distribution check

From the repository root:

```bash
python -m pip install build twine
cd frontend
npm ci
npm run build
cd ..
python scripts/bundle_assets.py
python -m build backend --sdist --wheel --outdir dist
python -m twine check dist/*
```

The frontend bundle is copied into `backend/leadmark/static` before building. It is intentionally generated, not committed; the wheel must contain `leadmark/static/index.html` and the files under `leadmark/static/assets/`.
