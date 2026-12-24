# Leadmark

Leadmark is a local-first work hub for managing tasks, people, leads, meetings, and ideas. It stores data as Markdown and YAML files and can version those files with local Git.

## Install and run

Requires Python 3.13 or newer. The published package includes the built web interface; users do not need Node.js.

```bash
pipx install leadmark
leadmark
```

Leadmark opens its local web app at `http://127.0.0.1:9420`. Use `LEADMARK_PORT` to choose another port. By default, the server listens only on the local machine.

The app and its Python environment are separate from your work data. User data is stored under `~/.leadmark` by default; configure another location with `LEADMARK_DATA_DIR` or the Settings screen.

## Documentation

See the [repository README](https://github.com/erdcpatel/leadmark#readme) for features, configuration, source installation, and usage. Report problems in [GitHub Issues](https://github.com/erdcpatel/leadmark/issues).
