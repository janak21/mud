# Clients

This repo holds the system and no client. Each client is its own private repo, cloned here as `clients/<name>/`, which this repo ignores.

```
git clone git@github.com:<owner>/<client-repo>.git clients/<name>
```

Paths, hooks and scripts all use `clients/<name>/`, so nothing else changes. Commit a client's changes inside its folder. `/new-client` sets up a new one.
