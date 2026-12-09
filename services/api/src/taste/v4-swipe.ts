import { V4_SWIPE_BUILDABLE, type V4FormatArchetype, type V4SwipeItem, type V4SwipeStructure, type V4SwipeThought } from "@a11-wild/shared";
import { v4SwipeTags } from "./v4-swipe-tags.js";
import { type Item, record, type Table } from "../store/table.js";

/** Isolated DynamoDB partition for Engine v4 winning-format swipe references. Never mixed into pk = "SWIPE". */
export const V4_SWIPE_PK = "V4_SWIPE";

export interface V4SwipeSearchInput {
  query?: string;
  category?: string;
  archetype?: V4FormatArchetype;
  minDays?: number;
  includeUnavailable?: boolean;
  limit?: number;
  /** The kind of thought the new ad's words carry. */
  thought?: V4SwipeThought;
  structure?: V4SwipeStructure;
  /** Leave out the references a layout cannot remake honestly (they need a photograph of a prop, a room, hands or a person). */
  buildable?: boolean;
  /** One reference of each structure first, so a shortlist holds different ways to carry one thought. */
  spread?: boolean;
}

const tagged = (item: V4SwipeItem): V4SwipeItem => ({ ...item, ...v4SwipeTags(item.id) });
export const v4Buildable = (item: Pick<V4SwipeItem, "needs">) => item.needs !== undefined && V4_SWIPE_BUILDABLE.includes(item.needs);

/**
 * Isolated swipe file library for Engine v4 ("Winning-Format Adaptation").
 * Backed by DynamoDB pk = "V4_SWIPE" and S3 prefix "v4-swipe/".
 * Engine v1/v2/v3 swipe_search (pk = "SWIPE") never reads from this store.
 */
export class V4SwipeLibrary {
  constructor(
    private readonly table: Table,
    private readonly now: () => Date,
  ) {}

  async put(item: Omit<V4SwipeItem, "importedAt"> & { importedAt?: string }): Promise<V4SwipeItem> {
    const saved: V4SwipeItem = { ...item, importedAt: item.importedAt ?? this.now().toISOString() };
    await this.table.put({ pk: V4_SWIPE_PK, sk: saved.id, ...saved });
    return saved;
  }

  async get(id: string): Promise<V4SwipeItem | undefined> {
    const found = await this.table.get<Item & V4SwipeItem>(V4_SWIPE_PK, id);
    return found ? tagged(record<V4SwipeItem>(found)) : undefined;
  }

  /**
   * Filters isolated v4 static ads by category, archetype, keyword query, and minimum longevity (`minDays`),
   * sorted by longevity (`days` descending) then `rank` ascending.
   */
  async search(input: V4SwipeSearchInput = {}): Promise<{ total: number; items: V4SwipeItem[]; categories: string[]; archetypes: V4FormatArchetype[] }> {
    const wanted = (input.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const wantedCat = input.category?.trim().toLowerCase();
    const minDays = input.minDays ?? 0;
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);

    const raw = await this.table.query<Item & V4SwipeItem>(V4_SWIPE_PK);
    const all = raw.map((item) => tagged(record<V4SwipeItem>(item)));
    const categories = [...new Set(all.map((item) => item.category).filter(Boolean))].sort();
    const archetypes = [...new Set(all.map((item) => item.archetype))].sort() as V4FormatArchetype[];

    const matched = all
      .filter((item) => {
        if (!input.includeUnavailable && item.mediaStatus === "unavailable") return false;
        if (wantedCat && !item.category.toLowerCase().includes(wantedCat)) return false;
        if (input.archetype && item.archetype !== input.archetype) return false;
        if (item.days < minDays) return false;
        if (input.thought && item.thought !== input.thought) return false;
        if (input.structure && item.structure !== input.structure) return false;
        if (input.buildable && !v4Buildable(item)) return false;
        if (wanted.length === 0) return true;
        const text = `${item.brand} ${item.category} ${item.hook} ${item.angle} ${item.copy} ${item.archetype}`.toLowerCase();
        return wanted.every((word) => text.includes(word));
      })
      .sort((a, b) => b.days - a.days || a.rank - b.rank || a.id.localeCompare(b.id));

    if (!input.spread) return { total: matched.length, items: matched.slice(0, limit), categories, archetypes };
    // The longest-running reference of each structure, then the rest in order.
    const first = new Map<string, V4SwipeItem>();
    for (const item of matched) if (!first.has(item.structure ?? "")) first.set(item.structure ?? "", item);
    const leaders = [...first.values()];
    const spread = [...leaders, ...matched.filter((item) => !leaders.includes(item))];
    return { total: matched.length, items: spread.slice(0, limit), categories, archetypes };
  }
}
