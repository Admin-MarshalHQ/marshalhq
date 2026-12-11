BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path TO public;
-- CreateTable
CREATE TABLE "BetaSignupCode" (
    "tokenHash" TEXT NOT NULL,
    "inboxHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BetaSignupCode_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "BetaRegistration" (
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "terms" TEXT NOT NULL,
    "notice" TEXT NOT NULL,
    "termsVersion" TEXT NOT NULL,
    "noticeVersion" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "hirerRef" TEXT,

    CONSTRAINT "BetaRegistration_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "BetaDecision" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "reviewer" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "hirerRef" TEXT,
    "evidence" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BetaDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BetaSignupCode_expiresAt_idx" ON "BetaSignupCode"("expiresAt");

-- CreateIndex
CREATE INDEX "BetaSignupCode_inboxHash_idx" ON "BetaSignupCode"("inboxHash");

-- CreateIndex
CREATE INDEX "BetaRegistration_status_acceptedAt_idx" ON "BetaRegistration"("status", "acceptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BetaDecision_userId_revision_key" ON "BetaDecision"("userId", "revision");

-- AddForeignKey
ALTER TABLE "BetaRegistration" ADD CONSTRAINT "BetaRegistration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BetaDecision" ADD CONSTRAINT "BetaDecision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "BetaRegistration"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE public."BetaRegistration" ADD CONSTRAINT beta_role CHECK ("role" IN ('MANAGER','MARSHAL')),
    ADD CONSTRAINT beta_status CHECK ("status" IN ('PENDING','APPROVED','HELD')),
    ADD CONSTRAINT beta_hirer CHECK (("role" = 'MANAGER' AND "status" = 'APPROVED') = ("hirerRef" IS NOT NULL));
ALTER TABLE public."BetaDecision" ADD CONSTRAINT beta_decision CHECK (decision IN ('APPROVED','HELD'));
ALTER TABLE public."BetaSignupCode" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."BetaRegistration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."BetaDecision" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."BetaSignupCode", public."BetaRegistration", public."BetaDecision" FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON public."BetaSignupCode", public."BetaRegistration", public."BetaDecision" FROM %I', api_role);
  END LOOP;
END;
$$;
COMMIT;
