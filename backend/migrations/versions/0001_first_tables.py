"""첫 테이블 6개. 설계: 프로젝트 문서 DB설계 v1"""
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

STATEMENTS = [
    """
    CREATE TABLE region (
      code         text PRIMARY KEY,
      parent_code  text REFERENCES region(code),
      name         text NOT NULL,
      province     text,
      lon          double precision,
      lat          double precision,
      island_group text,               -- 'jeju' | 'ulleung' | NULL(육지)
      UNIQUE (code, parent_code)
    )
    """,
    """
    CREATE INDEX ON region (parent_code)
    """,
    """
    CREATE TABLE meeting (
      id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      slug             text NOT NULL UNIQUE CHECK (length(slug) >= 20),
      title            text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 24),
      created_at       timestamptz NOT NULL DEFAULT now(),
      last_activity_at timestamptz NOT NULL DEFAULT now()
    )
    """,
    """
    CREATE INDEX ON meeting (last_activity_at)
    """,
    """
    CREATE TABLE participant (
      id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      meeting_id    bigint NOT NULL REFERENCES meeting(id) ON DELETE CASCADE,
      name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 12),
      password_hash text NOT NULL,
      origin_code   text REFERENCES region(code),
      icon          text NOT NULL,
      is_host       boolean NOT NULL DEFAULT false,
      excluded      boolean NOT NULL DEFAULT false,
      created_at    timestamptz NOT NULL DEFAULT now(),
      UNIQUE (id, meeting_id)
    )
    """,
    """
    CREATE INDEX ON participant (meeting_id)
    """,
    """
    CREATE UNIQUE INDEX one_host_per_meeting ON participant (meeting_id) WHERE is_host
    """,
    """
    CREATE TABLE choice (
      participant_id bigint NOT NULL REFERENCES participant(id) ON DELETE CASCADE,
      region_code    text NOT NULL REFERENCES region(code),
      level          smallint NOT NULL CHECK (level BETWEEN 0 AND 3),
      auto_level     smallint CHECK (auto_level BETWEEN 0 AND 3),
      updated_at     timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (participant_id, region_code)
    )
    """,
    """
    CREATE TABLE decision (
      meeting_id  bigint NOT NULL REFERENCES meeting(id) ON DELETE CASCADE,
      scope_code  text NOT NULL REFERENCES region(code),
      region_code text NOT NULL,
      decided_by  bigint NOT NULL,
      decided_at  timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (meeting_id, scope_code),
      FOREIGN KEY (region_code, scope_code) REFERENCES region(code, parent_code),
      FOREIGN KEY (decided_by, meeting_id) REFERENCES participant(id, meeting_id)
        ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE meeting_stats (
      id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      created_month date     NOT NULL,   -- 모임을 만든 달의 1일 (한국 시간)
      participants  integer  NOT NULL,
      painted       integer  NOT NULL,   -- 한 칸이라도 칠해진 사람 (자동 색칠 포함)
      decided       boolean  NOT NULL,   -- 삭제 시점에 결정이 하나라도 있는지
      auto_cells    integer  NOT NULL,
      edited_cells  integer  NOT NULL
    )
    """,
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    for table in ("meeting_stats", "decision", "choice", "participant", "meeting", "region"):
        op.execute(f"DROP TABLE {table}")
