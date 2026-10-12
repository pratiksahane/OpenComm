ALTER TABLE "ProviderConfig"
ADD COLUMN "emailProvider" TEXT NOT NULL DEFAULT 'smtp',
ADD COLUMN "resendApiKeyEncrypted" TEXT;
