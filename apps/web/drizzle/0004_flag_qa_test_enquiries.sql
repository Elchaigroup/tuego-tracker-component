-- Flag existing QA submissions as test, by the same rule ingest now applies (looksLikeTestSubmission).
UPDATE "enquiries" SET "is_test" = true
WHERE "is_test" = false
  AND (lower(trim("work_email")) ~ '@([a-z0-9-]+\.)*(example\.(com|net|org)|example|test|invalid|localhost)$'
    OR "full_name" ~* '\mqa[[:space:]_-]*test\M' OR "company" ~* '\mqa[[:space:]_-]*test\M'
    OR lower(trim("full_name")) = 'test' OR lower(trim("company")) = 'test');--> statement-breakpoint
-- Recount each contact's real enquiries now that those are test records.
UPDATE "contacts" c SET "enquiry_count" = sub.n
FROM (SELECT ct.id, count(e.id) FILTER (WHERE e.is_test = false AND e.is_spam = false) AS n
      FROM "contacts" ct LEFT JOIN "enquiries" e ON e.contact_id = ct.id GROUP BY ct.id) sub
WHERE c.id = sub.id AND c.enquiry_count <> sub.n;
