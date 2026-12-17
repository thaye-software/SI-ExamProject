CREATE TYPE "FixtureStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "ReportStatus" AS ENUM ('DRAFT', 'SUBMITTED');

CREATE TABLE "club" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "city" VARCHAR(80) NOT NULL,
    "home_ground" VARCHAR(120) NOT NULL,
    CONSTRAINT "club_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "fixture" (
    "id" SERIAL NOT NULL,
    "home_club_id" INTEGER NOT NULL,
    "away_club_id" INTEGER NOT NULL,
    "kickoff_at" TIMESTAMP(3) NOT NULL,
    "venue" VARCHAR(120) NOT NULL,
    "status" "FixtureStatus" NOT NULL DEFAULT 'SCHEDULED',
    CONSTRAINT "fixture_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fixture_different_clubs" CHECK ("home_club_id" <> "away_club_id")
);

CREATE TABLE "referee" (
    "id" SERIAL NOT NULL,
    "oauth_subject" VARCHAR(80) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    CONSTRAINT "referee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "match_report" (
    "id" SERIAL NOT NULL,
    "fixture_id" INTEGER NOT NULL,
    "referee_id" INTEGER NOT NULL,
    "home_score" INTEGER NOT NULL,
    "away_score" INTEGER NOT NULL,
    "summary" VARCHAR(1000) NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "match_report_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "match_report_home_score_nonnegative" CHECK ("home_score" >= 0),
    CONSTRAINT "match_report_away_score_nonnegative" CHECK ("away_score" >= 0)
);

CREATE UNIQUE INDEX "club_name_key" ON "club"("name");
CREATE INDEX "club_city_idx" ON "club"("city");
CREATE INDEX "fixture_home_club_id_idx" ON "fixture"("home_club_id");
CREATE INDEX "fixture_away_club_id_idx" ON "fixture"("away_club_id");
CREATE INDEX "fixture_kickoff_at_idx" ON "fixture"("kickoff_at");
CREATE INDEX "fixture_status_idx" ON "fixture"("status");
CREATE UNIQUE INDEX "referee_oauth_subject_key" ON "referee"("oauth_subject");
CREATE UNIQUE INDEX "match_report_fixture_id_key" ON "match_report"("fixture_id");
CREATE INDEX "match_report_referee_id_idx" ON "match_report"("referee_id");
CREATE INDEX "match_report_status_idx" ON "match_report"("status");

ALTER TABLE "fixture" ADD CONSTRAINT "fixture_home_club_id_fkey"
    FOREIGN KEY ("home_club_id") REFERENCES "club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fixture" ADD CONSTRAINT "fixture_away_club_id_fkey"
    FOREIGN KEY ("away_club_id") REFERENCES "club"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "match_report" ADD CONSTRAINT "match_report_fixture_id_fkey"
    FOREIGN KEY ("fixture_id") REFERENCES "fixture"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "match_report" ADD CONSTRAINT "match_report_referee_id_fkey"
    FOREIGN KEY ("referee_id") REFERENCES "referee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

