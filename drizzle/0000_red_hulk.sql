CREATE TABLE `activity_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`brandId` int,
	`userId` int NOT NULL,
	`action` varchar(255) NOT NULL,
	`entity` varchar(64) NOT NULL,
	`entityId` int,
	`reelId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `activity_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `app_meta` (
	`k` varchar(64) NOT NULL,
	`v` text NOT NULL,
	CONSTRAINT `app_meta_k` PRIMARY KEY(`k`)
);
--> statement-breakpoint
CREATE TABLE `approvals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reelId` int NOT NULL,
	`reviewerId` int NOT NULL,
	`decision` enum('approved','changes_requested') NOT NULL,
	`comment` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `approvals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `batches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` int NOT NULL,
	`weekStart` varchar(10) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `batches_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `brands` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`logoUrl` text,
	`colors` json,
	`fonts` json,
	`language` enum('Kannada','English','Hindi'),
	`platforms` json,
	`audience` text,
	`tone` varchar(255),
	`description` text,
	`profileComplete` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `brands_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`company` varchar(160) NOT NULL,
	`contactName` varchar(160) NOT NULL,
	`contactEmail` varchar(320) NOT NULL,
	`brandIds` json NOT NULL,
	`userId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `clients_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` int NOT NULL,
	`folderId` int,
	`reelId` int,
	`stage` int,
	`name` varchar(255) NOT NULL,
	`mimeType` varchar(160) NOT NULL,
	`type` enum('image','video','audio','pdf','doc','text') NOT NULL,
	`size` bigint NOT NULL,
	`url` text NOT NULL,
	`storageKey` varchar(512),
	`uploadedBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `folders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` int NOT NULL,
	`parentId` int,
	`name` varchar(255) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `folders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `integrations` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`provider` enum('openai','anthropic','gemini','openrouter','apify','firecrawl','mcp') NOT NULL,
	`secretEnc` text NOT NULL,
	`last4` varchar(8),
	`status` enum('connected','not_connected') NOT NULL DEFAULT 'not_connected',
	`lastError` text,
	`lastTestedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `integrations_id` PRIMARY KEY(`id`),
	CONSTRAINT `integrations_ws_provider` UNIQUE(`workspaceId`,`provider`)
);
--> statement-breakpoint
CREATE TABLE `invites` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`email` varchar(320) NOT NULL,
	`role` enum('admin','producer','editor','client') NOT NULL,
	`brandIds` json NOT NULL,
	`clientId` int,
	`token` varchar(64) NOT NULL,
	`status` enum('pending','accepted','expired') NOT NULL DEFAULT 'pending',
	`invitedBy` int NOT NULL,
	`acceptedBy` int,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `invites_id` PRIMARY KEY(`id`),
	CONSTRAINT `invites_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `members` (
	`id` int AUTO_INCREMENT NOT NULL,
	`workspaceId` int NOT NULL,
	`userId` int NOT NULL,
	`role` enum('admin','producer','editor','client') NOT NULL,
	`brandIds` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `members_id` PRIMARY KEY(`id`),
	CONSTRAINT `members_ws_user` UNIQUE(`workspaceId`,`userId`)
);
--> statement-breakpoint
CREATE TABLE `niches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`instructions` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `niches_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `password_resets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`tokenHash` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`usedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `password_resets_id` PRIMARY KEY(`id`),
	CONSTRAINT `password_resets_tokenHash_unique` UNIQUE(`tokenHash`)
);
--> statement-breakpoint
CREATE TABLE `reel_comments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reelId` int NOT NULL,
	`userId` int NOT NULL,
	`stage` int,
	`body` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reel_comments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reel_stage_data` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reelId` int NOT NULL,
	`stage` int NOT NULL,
	`fields` json,
	`done` boolean NOT NULL DEFAULT false,
	`doneBy` int,
	`doneAt` timestamp,
	CONSTRAINT `reel_stage_data_id` PRIMARY KEY(`id`),
	CONSTRAINT `rsd_reel_stage` UNIQUE(`reelId`,`stage`)
);
--> statement-breakpoint
CREATE TABLE `reels` (
	`id` int AUTO_INCREMENT NOT NULL,
	`batchId` int NOT NULL,
	`brandId` int NOT NULL,
	`topicId` int,
	`title` varchar(400) NOT NULL,
	`currentStage` int NOT NULL DEFAULT 1,
	`assigneeIds` json,
	`status` enum('on_track','overdue','changes_requested','approved','scheduled') NOT NULL DEFAULT 'on_track',
	`position` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `reels_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`reelId` int NOT NULL,
	`brandId` int NOT NULL,
	`date` varchar(10) NOT NULL,
	`platforms` json NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `schedules_id` PRIMARY KEY(`id`),
	CONSTRAINT `schedules_reelId_unique` UNIQUE(`reelId`)
);
--> statement-breakpoint
CREATE TABLE `topics` (
	`id` int AUTO_INCREMENT NOT NULL,
	`runId` int,
	`brandId` int NOT NULL,
	`title` varchar(400) NOT NULL,
	`whyTrending` text,
	`hook` text,
	`sources` json,
	`factCheck` enum('verified','needs_check') NOT NULL DEFAULT 'needs_check',
	`factCheckNote` text,
	`score` int NOT NULL DEFAULT 50,
	`status` enum('new','picked','backlog') NOT NULL DEFAULT 'new',
	`origin` varchar(32) NOT NULL DEFAULT 'trending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `topics_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `trend_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`brandId` int NOT NULL,
	`nicheId` int NOT NULL,
	`status` enum('searching','finding','fact_checking','done','failed') NOT NULL DEFAULT 'searching',
	`progress` int NOT NULL DEFAULT 0,
	`message` text,
	`provider` varchar(64),
	`sourceCount` int NOT NULL DEFAULT 0,
	`topicCount` int NOT NULL DEFAULT 0,
	`createdBy` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`finishedAt` timestamp,
	CONSTRAINT `trend_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(120) NOT NULL,
	`email` varchar(320) NOT NULL,
	`passwordHash` varchar(255) NOT NULL,
	`avatarUrl` text,
	`currentWorkspaceId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `workspaces` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`ownerId` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `workspaces_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `activity_ws` ON `activity_log` (`workspaceId`,`createdAt`);--> statement-breakpoint
CREATE INDEX `files_brand_folder` ON `files` (`brandId`,`folderId`);--> statement-breakpoint
CREATE INDEX `folders_brand_parent` ON `folders` (`brandId`,`parentId`);--> statement-breakpoint
CREATE INDEX `topics_brand` ON `topics` (`brandId`);