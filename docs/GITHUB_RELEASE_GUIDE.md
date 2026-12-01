# GitHub release guide
CI (.github/workflows/ci.yml) runs lint, build, tests, audit, Docker builds and a gitleaks scan. CodeQL runs weekly and on main. Tag releases as vX.Y.Z after CI is green. Never commit .env files.
