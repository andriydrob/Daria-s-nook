CREATE TABLE "reading_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"book_id" uuid NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"start_page" smallint NOT NULL,
	"end_page" smallint,
	CONSTRAINT "reading_sessions_pages" CHECK ("reading_sessions"."start_page" >= 0 and ("reading_sessions"."end_page" is null or "reading_sessions"."end_page" >= "reading_sessions"."start_page"))
);
--> statement-breakpoint
ALTER TABLE "reading_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "spoiler" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_books" ADD COLUMN "current_page" smallint;--> statement-breakpoint
ALTER TABLE "user_books" ADD COLUMN "total_pages" smallint;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_sessions" ADD CONSTRAINT "reading_sessions_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reading_sessions_one_active" ON "reading_sessions" USING btree ("user_id") WHERE "reading_sessions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "reading_sessions_user_time_idx" ON "reading_sessions" USING btree ("user_id","started_at");--> statement-breakpoint
ALTER TABLE "user_books" ADD CONSTRAINT "user_books_pages" CHECK ("user_books"."current_page" >= 0 and "user_books"."total_pages" > 0);