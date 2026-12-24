ALTER TABLE "attempts" ADD COLUMN "graded_at" timestamp;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "score" integer;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "max_score" integer;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "percentage" integer;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "correct_answers" integer;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "total_questions" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "attempt_answers_attempt_question_unique" ON "attempt_answers" USING btree ("attempt_id","question_id");