import type { ImageKind, PixelJob, V4LayoutVariant } from "@a11-wild/shared";
import { Refusal } from "../mcp/registry.js";
import { type Item, record, type Table } from "../store/table.js";

const pk = (batchId: string) => `BATCH#${batchId}`;
const sk = (jobId: string) => `JOB#${jobId}`;

/** A job as the studio keeps it: what the tool was sent, and where its picture and its result go. */
export interface StoredJob extends PixelJob {
  input: Record<string, unknown>;
  resultKey: string;
  /** For a tool that makes a picture: where it goes and what it is. */
  out?: { key: string; kind: ImageKind; ideaId?: string; fromId?: string; rootId?: string; pack?: string; wordsVersion?: number };
  /** A layout of Engine v4: its variant, and the earlier draft of that variant it takes the place of. */
  layout?: { variant: V4LayoutVariant; redoOf?: string };
  /** Where the words and the logo go on a layout, as the tool that built it said. */
  set?: Record<string, unknown>;
}

export const jobView = ({ input: _input, resultKey: _resultKey, out: _out, layout: _layout, set: _set, ...job }: StoredJob): PixelJob => job;

/** The pixel jobs of a batch. */
export class JobStore {
  constructor(
    private readonly table: Table,
    private readonly now: () => Date,
  ) {}

  async add(job: Omit<StoredJob, "status" | "createdAt" | "updatedAt">): Promise<StoredJob> {
    const at = this.now().toISOString();
    const stored: StoredJob = { ...job, status: "queued", createdAt: at, updatedAt: at };
    await this.table.put({ pk: pk(job.batchId), sk: sk(job.id), ...stored });
    return stored;
  }

  async find(batchId: string, jobId: string): Promise<StoredJob | undefined> {
    const item = await this.table.get<Item & StoredJob>(pk(batchId), sk(jobId));
    return item ? record<StoredJob>(item) : undefined;
  }

  /** The layout builds of an idea that have not ended: each holds its variant until pixel_status reads its result. */
  async building(batchId: string, ideaId: string): Promise<StoredJob[]> {
    const items = await this.table.query<Item & StoredJob>(pk(batchId), { prefix: "JOB#" });
    return items.map((item) => record<StoredJob>(item)).filter((job) => job.layout && job.status === "queued" && job.out?.kind === "draft" && job.out.ideaId === ideaId);
  }

  async get(batchId: string, jobId: string): Promise<StoredJob> {
    const item = await this.table.get<Item & StoredJob>(pk(batchId), sk(jobId));
    if (!item) throw new Refusal(`This batch has no pixel job ${jobId}.`);
    return record<StoredJob>(item);
  }

  /**
   * Ends a job. The first read here saves its result in the end mark; every write of the job takes its
   * result from that mark, so a second read cannot replace the first one's. Returns nothing when the job had already ended.
   */
  async end(job: StoredJob, result: Partial<Pick<StoredJob, "line" | "passed" | "madeId" | "error" | "set">> & { status: "done" | "failed" }): Promise<StoredJob | undefined> {
    const mark = { pk: pk(job.batchId), sk: `ENDED#${job.id}` };
    const first = await this.table.put({ ...mark, result, updatedAt: this.now().toISOString() }, { ifNotExists: true });
    // A read that set the mark and then stopped left the job queued: this one writes its end.
    if (!first && (await this.get(job.batchId, job.id)).status !== "queued") return undefined;
    const saved = await this.table.get<Item & { result?: typeof result; updatedAt?: string }>(mark.pk, mark.sk);
    const ended: StoredJob = { ...job, ...(saved?.result ?? result), updatedAt: saved?.updatedAt ?? this.now().toISOString() };
    await this.table.put({ pk: pk(job.batchId), sk: sk(job.id), ...ended });
    return first ? ended : undefined;
  }
}
