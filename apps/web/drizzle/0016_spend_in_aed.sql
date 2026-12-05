-- Every amount in the tracker is in AED. USD spend already stored is converted at the fixed peg (1 USD = 3.6725 AED).
UPDATE "ad_insights_daily" SET "spend" = round("spend" * 3.6725, 2), "currency" = 'AED' WHERE "currency" = 'USD';
