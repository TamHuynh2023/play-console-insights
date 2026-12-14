import type { GoogleClient } from "./http.js";

const BASE_URL = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

type RawTimestamp = {
  seconds?: string | number;
  nanos?: number;
};

type RawUserComment = {
  text?: string;
  reviewerLanguage?: string;
  starRating?: number;
  appVersionCode?: number;
  appVersionName?: string;
  device?: string;
  androidOsVersion?: number;
  thumbsUpCount?: number;
  lastModified?: RawTimestamp;
};

type RawDeveloperComment = {
  text?: string;
  lastModified?: RawTimestamp;
};

type RawComment = {
  userComment?: RawUserComment;
  developerComment?: RawDeveloperComment;
};

type RawReview = {
  reviewId?: string;
  authorName?: string;
  comments?: RawComment[];
};

type RawReviewsListResponse = {
  reviews?: RawReview[];
  tokenPagination?: {
    nextPageToken?: string;
  };
};

type RawReplyResult = {
  replyText?: string;
  lastEdited?: RawTimestamp;
};

type RawReplyResponse = {
  result?: RawReplyResult;
};

type RawAppEdit = {
  id?: string;
};

type RawLocalizedText = {
  language?: string;
  text?: string;
};

type RawTrackRelease = {
  name?: string;
  status?: string;
  versionCodes?: string[];
  userFraction?: number;
  releaseNotes?: RawLocalizedText[];
} & Record<string, unknown>;

type RawTrack = {
  track?: string;
  releases?: RawTrackRelease[];
} & Record<string, unknown>;

type RawTracksListResponse = {
  tracks?: RawTrack[];
};

export type ReviewReplyInfo = {
  text: string;
  lastModified: string;
};

export type ReviewInfo = {
  id: string;
  author: string;
  stars: number;
  text: string;
  language: string;
  versionCode: number | null;
  versionName: string;
  device: string;
  androidSdk: number;
  lastModified: string;
  thumbsUp: number;
  reply: ReviewReplyInfo | null;
};

export type ReleaseNoteInfo = {
  language: string;
  text: string;
};

export type ReleaseInfo = {
  name: string;
  status: string;
  versionCodes: string[];
  userFraction: number | null;
  releaseNotes: ReleaseNoteInfo[];
};

export type TrackInfo = {
  track: string;
  releases: ReleaseInfo[];
};

export type RolloutAction = "set_fraction" | "halt" | "resume" | "complete";

export type UpdateRolloutOptions = {
  track?: string;
  action: RolloutAction;
  fraction?: number;
};

export type RolloutState = {
  status: string;
  userFraction: number | null;
  versionCodes: string[];
};

export type RolloutChange = {
  before: RolloutState;
  after: RolloutState;
};

export type PostedReply = {
  reviewId: string;
  text: string;
  lastModified: string | null;
};

function appUrl(app: string): string {
  return `${BASE_URL}/${encodeURIComponent(app)}`;
}

function timestampIso(timestamp: RawTimestamp | undefined): string {
  if (timestamp === undefined || timestamp.seconds === undefined) {
    return "";
  }
  const seconds = Number(timestamp.seconds);
  if (!Number.isFinite(seconds)) {
    return "";
  }
  const nanos = timestamp.nanos ?? 0;
  return new Date(seconds * 1000 + Math.floor(nanos / 1_000_000)).toISOString();
}

function mapReview(raw: RawReview): ReviewInfo {
  const comments = raw.comments ?? [];
  const user = comments.find((comment) => comment.userComment !== undefined)?.userComment;
  let developer: RawDeveloperComment | undefined;
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const comment = comments[index];
    if (comment?.developerComment !== undefined) {
      developer = comment.developerComment;
      break;
    }
  }
  return {
    id: raw.reviewId ?? "",
    author: raw.authorName ?? "",
    stars: user?.starRating ?? 0,
    text: user?.text ?? "",
    language: user?.reviewerLanguage ?? "",
    versionCode: user?.appVersionCode ?? null,
    versionName: user?.appVersionName ?? "",
    device: user?.device ?? "",
    androidSdk: user?.androidOsVersion ?? 0,
    lastModified: timestampIso(user?.lastModified),
    thumbsUp: user?.thumbsUpCount ?? 0,
    reply:
      developer === undefined
        ? null
        : { text: developer.text ?? "", lastModified: timestampIso(developer.lastModified) },
  };
}

export type ListReviewsOptions = {
  translationLanguage?: string;
  maxPages?: number;
};

export async function listReviews(
  client: GoogleClient,
  app: string,
  options: ListReviewsOptions = {},
): Promise<ReviewInfo[]> {
  const maxPages = options.maxPages ?? 10;
  const reviews: ReviewInfo[] = [];
  let token: string | undefined;
  for (let page = 0; page < maxPages; page += 1) {
    const response = await client.request<RawReviewsListResponse>({
      method: "GET",
      url: `${appUrl(app)}/reviews`,
      query: {
        maxResults: 100,
        translationLanguage: options.translationLanguage,
        token,
      },
    });
    for (const review of response.reviews ?? []) {
      reviews.push(mapReview(review));
    }
    token = response.tokenPagination?.nextPageToken;
    if (token === undefined || token === "") {
      break;
    }
  }
  return reviews;
}

export async function replyToReview(
  client: GoogleClient,
  app: string,
  reviewId: string,
  text: string,
): Promise<PostedReply> {
  if (text.length > 350) {
    throw new Error(`Reply text is ${text.length} characters; Google allows at most 350.`);
  }
  const response = await client.request<RawReplyResponse>({
    method: "POST",
    url: `${appUrl(app)}/reviews/${encodeURIComponent(reviewId)}:reply`,
    body: { replyText: text },
  });
  const lastModified = timestampIso(response.result?.lastEdited);
  return {
    reviewId,
    text: response.result?.replyText ?? text,
    lastModified: lastModified === "" ? null : lastModified,
  };
}

export type WithEditOptions = {
  commit: boolean;
};

export async function withEdit<T>(
  client: GoogleClient,
  app: string,
  fn: (editId: string) => Promise<T>,
  options: WithEditOptions,
): Promise<T> {
  const base = appUrl(app);
  const edit = await client.request<RawAppEdit>({
    method: "POST",
    url: `${base}/edits`,
    body: {},
  });
  const editId = edit.id;
  if (editId === undefined || editId === "") {
    throw new Error("Google Play returned no edit id.");
  }
  const editUrl = `${base}/edits/${encodeURIComponent(editId)}`;
  try {
    const result = await fn(editId);
    if (options.commit) {
      await client.request({ method: "POST", url: `${editUrl}:commit` });
    } else {
      await client.request({ method: "DELETE", url: editUrl });
    }
    return result;
  } catch (error) {
    try {
      await client.request({ method: "DELETE", url: editUrl });
    } catch {}
    throw error;
  }
}

function mapRelease(raw: RawTrackRelease): ReleaseInfo {
  return {
    name: raw.name ?? "",
    status: raw.status ?? "",
    versionCodes: raw.versionCodes ?? [],
    userFraction: raw.userFraction ?? null,
    releaseNotes: (raw.releaseNotes ?? []).map((note) => ({
      language: note.language ?? "",
      text: note.text ?? "",
    })),
  };
}

function mapTrack(raw: RawTrack): TrackInfo {
  return {
    track: raw.track ?? "",
    releases: (raw.releases ?? []).map(mapRelease),
  };
}

export async function getTracks(client: GoogleClient, app: string): Promise<TrackInfo[]> {
  return withEdit(
    client,
    app,
    async (editId) => {
      const response = await client.request<RawTracksListResponse>({
        method: "GET",
        url: `${appUrl(app)}/edits/${encodeURIComponent(editId)}/tracks`,
      });
      return (response.tracks ?? []).map(mapTrack);
    },
    { commit: false },
  );
}

function rolloutState(release: RawTrackRelease): RolloutState {
  return {
    status: release.status ?? "",
    userFraction: release.userFraction ?? null,
    versionCodes: release.versionCodes ?? [],
  };
}

export async function updateRollout(
  client: GoogleClient,
  app: string,
  options: UpdateRolloutOptions,
): Promise<RolloutChange> {
  const trackName = options.track ?? "production";
  return withEdit(
    client,
    app,
    async (editId) => {
      const url = `${appUrl(app)}/edits/${encodeURIComponent(editId)}/tracks/${encodeURIComponent(trackName)}`;
      const track = await client.request<RawTrack>({ method: "GET", url });
      const releases = track.releases ?? [];
      const current = releases.find(
        (release) => release.status === "inProgress" || release.status === "halted",
      );
      if (current === undefined) {
        throw new Error(`No in-progress or halted release on track "${trackName}".`);
      }
      const next: RawTrackRelease = { ...current };
      switch (options.action) {
        case "set_fraction": {
          const fraction = options.fraction;
          if (fraction === undefined) {
            throw new Error("set_fraction requires a fraction.");
          }
          if (!(fraction > 0 && fraction < 1)) {
            throw new Error(`fraction must be greater than 0 and less than 1, got ${fraction}.`);
          }
          const currentFraction = current.userFraction ?? 0;
          if (fraction <= currentFraction) {
            throw new Error(
              `fraction ${fraction} must be greater than the current fraction ${currentFraction}.`,
            );
          }
          next.status = "inProgress";
          next.userFraction = fraction;
          break;
        }
        case "halt":
          if (current.status !== "inProgress") {
            throw new Error(`Cannot halt a release with status "${current.status}".`);
          }
          next.status = "halted";
          break;
        case "resume":
          if (current.status !== "halted") {
            throw new Error(`Cannot resume a release with status "${current.status}".`);
          }
          next.status = "inProgress";
          break;
        case "complete":
          next.status = "completed";
          delete next.userFraction;
          break;
      }
      const nextReleases = releases.map((release) =>
        release === current ? next : release,
      );
      await client.request<RawTrack>({
        method: "PUT",
        url,
        body: { ...track, releases: nextReleases },
      });
      return { before: rolloutState(current), after: rolloutState(next) };
    },
    { commit: true },
  );
}
