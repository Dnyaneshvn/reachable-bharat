# The agent only. The API is a function on Vercel (vercel.json at the root of the repo).
FROM ghcr.io/astral-sh/uv:0.9-python3.12-bookworm-slim AS build
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --extra agent --no-install-project
COPY reachable ./reachable
RUN uv sync --frozen --no-dev --extra agent --no-editable

FROM python:3.12-slim-bookworm
WORKDIR /app
RUN useradd --create-home agent
COPY --from=build /app/.venv /app/.venv
USER agent
# Without a database this machine would keep runs in files that the API can't see. Refuse to start instead.
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 REACHABLE_NEEDS_SUPABASE=1
CMD ["reachable-agent", "start"]
