CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" text,
	"google_id" varchar(255),
	"name" varchar(120) NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"theme" varchar(16) DEFAULT 'light' NOT NULL,
	"accent_color" char(7),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_google_id_unique" UNIQUE("google_id"),
	CONSTRAINT "users_email_lowercase_check" CHECK ("users"."email" = lower("users"."email")),
	CONSTRAINT "users_theme_check" CHECK ("users"."theme" IN ('light', 'dark')),
	CONSTRAINT "users_accent_color_check" CHECK ("users"."accent_color" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" varchar(255) PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"school" varchar(120) NOT NULL,
	"subject" varchar(80),
	"grade_division" varchar(60) NOT NULL,
	"school_year" smallint NOT NULL,
	"shift" varchar(16),
	"color" char(7) NOT NULL,
	"icon" varchar(40) NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"nucleus_count" smallint DEFAULT 8 NOT NULL,
	"passing_score" smallint DEFAULT 7 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "courses_shift_check" CHECK ("courses"."shift" IN ('morning', 'afternoon', 'evening', 'night')),
	CONSTRAINT "courses_color_check" CHECK ("courses"."color" ~ '^#[0-9A-Fa-f]{6}$'),
	CONSTRAINT "courses_nucleus_count_check" CHECK ("courses"."nucleus_count" BETWEEN 1 AND 20),
	CONSTRAINT "courses_passing_score_check" CHECK ("courses"."passing_score" BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"first_name" varchar(80) NOT NULL,
	"last_name" varchar(80) NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "grades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"nucleus" smallint NOT NULL,
	"attempt" varchar(16) NOT NULL,
	"score" smallint,
	"absent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grades_student_nucleus_attempt_unique" UNIQUE("student_id","nucleus","attempt"),
	CONSTRAINT "grades_nucleus_check" CHECK ("grades"."nucleus" >= 1),
	CONSTRAINT "grades_attempt_check" CHECK ("grades"."attempt" IN ('exam', 'makeup_1', 'makeup_2')),
	CONSTRAINT "grades_score_check" CHECK ("grades"."score" BETWEEN 1 AND 10),
	CONSTRAINT "grades_score_or_absent_check" CHECK ("grades"."absent" = ("grades"."score" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grades" ADD CONSTRAINT "grades_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "courses_user_id_idx" ON "courses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "students_course_id_idx" ON "students" USING btree ("course_id");