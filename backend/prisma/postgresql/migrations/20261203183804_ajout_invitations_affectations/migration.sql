-- CreateTable
CREATE TABLE "assignment_invitations" (
    "id" SERIAL NOT NULL,
    "resource_id" INTEGER NOT NULL,
    "attendee_email" TEXT NOT NULL,
    "attendee_name" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "activity_code" TEXT NOT NULL,
    "activity" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "slots" TEXT NOT NULL,
    "organizer_id" INTEGER,
    "organizer_name" TEXT NOT NULL,
    "organizer_email" TEXT NOT NULL,
    "created_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),
    "updated_at" TEXT DEFAULT to_char(timezone('UTC'::text, now()), 'YYYY-MM-DD HH24:MI:SS'::text),

    CONSTRAINT "assignment_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assignment_invitations_uid_key" ON "assignment_invitations"("uid");

-- CreateIndex
CREATE INDEX "idx_assign_invit_resource" ON "assignment_invitations"("resource_id", "status");

