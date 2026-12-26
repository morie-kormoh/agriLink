-- The product is now called SaloneFarm. This updates saved text that people still read, including
-- text from when it was called AgriPay.
-- SMS already sent, payment records, agreed terms and the audit log are records of what happened,
-- so they stay.

UPDATE "Organization" SET "name" = 'SaloneFarm' WHERE "type" = 'PLATFORM' AND "name" IN ('AgriLink Salone', 'AgriPay Salone', 'AgriLink', 'AgriPay');
UPDATE "User" SET "name" = 'SaloneFarm Admin' WHERE "name" IN ('AgriLink Admin', 'AgriPay Admin');

UPDATE "FaqItem" SET "questionEn" = regexp_replace(regexp_replace("questionEn", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "questionEn" ~ 'Agri(Link|Pay)';
UPDATE "FaqItem" SET "answerEn" = regexp_replace(regexp_replace("answerEn", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "answerEn" ~ 'Agri(Link|Pay)';
UPDATE "FaqItem" SET "questionKri" = regexp_replace(regexp_replace("questionKri", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "questionKri" ~ 'Agri(Link|Pay)';
UPDATE "FaqItem" SET "answerKri" = regexp_replace(regexp_replace("answerKri", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "answerKri" ~ 'Agri(Link|Pay)';
UPDATE "SiteContent" SET "value" = (regexp_replace(regexp_replace("value"::text, '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g'))::jsonb WHERE "value"::text ~ 'Agri(Link|Pay)';
UPDATE "NotificationTemplate" SET "body" = regexp_replace(regexp_replace("body", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "body" ~ 'Agri(Link|Pay)';
UPDATE "LoanProduct" SET "description" = regexp_replace(regexp_replace("description", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "description" ~ 'Agri(Link|Pay)';
UPDATE "Campaign" SET "story" = regexp_replace(regexp_replace("story", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "story" ~ 'Agri(Link|Pay)';
UPDATE "Campaign" SET "riskDisclosure" = regexp_replace(regexp_replace("riskDisclosure", '\m([Aa])n Agri(Link|Pay)( Salone)?', '\1 SaloneFarm', 'g'), 'Agri(Link|Pay)( Salone)?', 'SaloneFarm', 'g') WHERE "riskDisclosure" ~ 'Agri(Link|Pay)';
