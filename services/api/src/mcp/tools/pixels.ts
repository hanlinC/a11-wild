import { V4_LAYOUT_VARIANTS } from "@a11-wild/shared";
import { z } from "zod";
import type { PixelService } from "../../pixels/service.js";
import { defineTool, type ToolDefinition } from "../registry.js";

const id = z.string().min(1).max(64);
const px = z.number().int().min(0).max(4096);
const fraction = z.number().min(0).max(1);
const colour = z.string().regex(/^#?[0-9a-fA-F]{6}$/, "A colour as RRGGBB.");
const box = z.tuple([px, px, px, px]);
const line = (most: number) => z.string().trim().min(1).max(most);
const point = z.tuple([px, px]);
const share = (low: number, high: number) => z.tuple([z.number().min(low).max(high), z.number().min(low).max(high), z.number().min(low).max(high), z.number().min(low).max(high)]);
const place = share(0, 1).describe("x0, y0, x1, y1 as shares of the picture.");
const bleed = share(-0.5, 1.5).describe("x0, y0, x1, y1 as shares of the picture; under 0 or over 1 runs off the edge.");
const role = z.enum(["bg", "ink", "accent", "white", "on"]);
const photoName = z.string().regex(/^(pack|food|prop|detail)-\d{1,2}$/, 'A saved photo name such as "pack-1".');
const packNumber = z.number().int().min(1).max(12);
const packNumberDescription = "Number the packs of a picture from the left, 1 to 12; each pack keeps its own result.";
const packCheckNumberDescription = `${packNumberDescription} This picture's layout and references use more than one pack photo: give pack, the pack's number from the left in this picture (1 if it shows only one pack).`;
const defaultPackNumber = packNumber
  .default(1)
  .describe(packNumberDescription);
const imageId = id.describe("A draft, a final, or a reprint or swap of one, of this batch.");

const cutout = z
  .object({
    darkMax: z.number().int().min(0).max(255).optional(),
    lightSat: fraction.optional(),
    lightMin: z.number().int().min(0).max(255).optional(),
    open: z.number().int().min(1).max(15).optional(),
    smooth: z.number().min(0).max(20).optional(),
    erode: z.number().int().min(0).max(10).optional(),
    outline: z.number().min(0).max(100).optional().describe("The step in brightness, in one pixel, that a light backdrop does not cross (12 by default; 0 turns it off). It keeps a white label at the pack's edge on a white backdrop. Raise it when a hard shadow stays with the pack."),
    edges: z.string().regex(/^(top|bottom|left|right)(,(top|bottom|left|right)){0,3}$/).optional(),
  })
  .strict();

const plan = z
  .object({
    size: z.tuple([z.literal(1024), z.literal(1280)]).default([1024, 1280]),
    bg: colour,
    shapes: z.array(z.object({ rect: z.tuple([fraction, fraction, fraction, fraction]), fill: colour }).strict()).max(12).default([]),
    products: z
      .array(
        z
          .object({
            cx: fraction,
            base: fraction,
            height: z.number().min(0.05).max(1),
            side: z.enum(["up", "L", "R"]).default("up"),
            rot: z.number().min(-15).max(15).default(0),
            photo: z.string().regex(/^(pack|food|prop)-\d{1,2}$/).optional(),
            cutout: cutout.optional(),
            box: box.optional(),
            blur: z.number().min(0).max(12).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict();

export function pixelTools({ pixels }: { pixels: PixelService }): ToolDefinition[] {
  return [
    defineTool({
      name: "layout_build",
      description:
        "Builds one draft, or one final, of a winning-format ad (v4) as a graphic layout, in code: clean cutouts of the product's real saved photos with a drawn shadow, on the brand's flat colours. Free: no image model is called, so there is no room, no surface and no prop to go wrong. An idea that remakes its reference (remake, no formatArchetype) is built from composition: look at the reference with v4_swipe_get and write its own structure as parts with places, each a share of the picture (x and y from 0 at the top left to 1). Keep what makes the reference work: what is largest, where the pack is and how it is turned, what the picture edge cuts, where the words stand. Carry over nothing of its brand. Colours are named by role (bg, ink, accent, white, or on for the colour that reads best there), so only the brand's palette is used. Draft a is the closest remake; b and c each change one thing (the ground colour, the turn of the pack, the side of the words) and say so to the owner. An idea with a formatArchetype is built from items, as before. Every text it prints must be in a saved fact named in facts: a number or a price that no fact holds is refused, as is a dash, and an offer on a top-of-funnel ad. It stops, and says why, when a text does not fit its place, when the place of the words comes close to a pack, when two packs touch without being one stack, when a pack cut by the edge loses too much of itself, when a colour pair is hard to read, or when the photo gives no clean cutout. Do not put the headline or the subline in a part: type_set sets the approved words in words.at and the logo in logo. Use one headline and one short line; a layout with many texts is not a remake of a winner. For a final, give fromId (the draft the owner picked): the studio builds that same layout at full size and uses nothing else of the call. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        ideaId: id,
        variant: z.enum(V4_LAYOUT_VARIANTS).describe("Which of the three arrangements of the format."),
        fromId: id.optional().describe("For a final only: the draft the owner picked."),
        bg: colour.optional().describe("The flat background, from the brand's saved palette (or FFFFFF). Needed for a draft."),
        ink: colour.optional().describe("The colour of the text, from the brand's saved palette. Needed for a draft."),
        accent: colour.optional().describe("The colour of panels, stars and the one loud part, from the brand's saved palette. Needed for a draft."),
        items: z
          .object({
            kicker: line(60).optional().describe("editorial-headline, product-hero: one short line beside the words."),
            stat: line(12).optional().describe("stat-frame: the big number with its unit, such as 5 sec or 92%."),
            label: line(60).optional().describe("stat-frame: what the number counts."),
            price: line(14).optional().describe("offer-anchor: the price now, such as S$49."),
            was: line(14).optional().describe("offer-anchor: the usual price, drawn struck through."),
            note: line(34).optional().describe("offer-anchor: one line under the price, such as the delivery term."),
            ours: line(26).optional().describe("us-vs-them: the name of our column."),
            theirs: line(26).optional().describe("us-vs-them: the name of the other column: a kind of product, never a named brand."),
            rows: z.array(z.object({ ours: line(34), theirs: line(34) }).strict()).min(3).max(4).optional().describe("us-vs-them: three or four rows."),
            callouts: z.array(z.object({ text: line(44) }).strict()).min(3).max(4).optional().describe("annotated-callout: three or four short facts set as plain words beside the product."),
            quote: line(150).optional().describe("social-proof: a buyer's words, exactly as a saved fact quotes them."),
            by: line(40).optional().describe("social-proof: who said it, as the source names them."),
            rating: line(5).optional().describe("social-proof: the rating out of 5 as a number, such as 4.8."),
            count: line(30).optional().describe("social-proof: how many reviews, such as 1,204 reviews."),
          })
          .strict()
          .optional()
          .describe("What the format prints beside the approved words. Each part is a saved fact."),
        facts: z.array(id).max(8).optional().describe("The ids of the saved facts that hold what the items say."),
        products: z.array(photoName).min(1).max(3).optional().describe("The real photos to show, from the idea's shows. Default: its first pack photo. Only offer-anchor shows more than one."),
        family: z.string().min(1).max(60).optional().describe("The font family, one saved with font_save. Default: the brand kit's first font."),
        weight: z.number().int().min(100).max(1000).default(800),
        subFamily: z.string().min(1).max(60).optional(),
        subWeight: z.number().int().min(300).max(1000).default(500),
        composition: z
          .object({
            parts: z
              .array(
                z.discriminatedUnion("kind", [
                  z.object({ kind: z.literal("pack"), photo: z.number().int().min(0).max(2).default(0).describe("Which photo of products, from 0."), cx: z.number().min(-0.3).max(1.3).describe("The centre of the pack, across."), base: z.number().min(0.1).max(1.4).describe("The lowest point of the pack, down."), height: z.number().min(0.08).max(1.2).describe("The height of the pack before it is turned."), turn: z.number().min(-45).max(45).default(0).describe("Degrees, anticlockwise."), cut: z.boolean().default(false).describe("True when the reference lets the picture edge cut its pack."), group: z.string().min(1).max(12).optional().describe("Packs of one group may overlap as one stack."), shadow: z.enum(["floor", "lay", "none"]).optional() }).strict(),
                  z.object({ kind: z.literal("text"), text: line(90), at: place, size: z.number().min(0.018).max(0.4).describe("The height of the type, as a share of the picture height."), lines: z.number().int().min(1).max(4).default(2), align: z.enum(["left", "center", "right"]).default("left"), valign: z.enum(["top", "center", "bottom"]).default("top"), heavy: z.boolean().default(false), caps: z.boolean().default(false), colour: role.optional() }).strict(),
                  z.object({ kind: z.literal("price"), price: line(14), was: line(14).optional().describe("The usual price, drawn struck through."), at: place, align: z.enum(["left", "center"]).default("left"), colour: role.optional() }).strict(),
                  z.object({ kind: z.literal("stars"), rating: z.number().min(0).max(5), at: place, align: z.enum(["left", "center"]).default("left"), colour: role.optional() }).strict(),
                  z.object({ kind: z.literal("panel"), at: bleed, radius: z.number().min(0).max(0.08).default(0.02), colour: role.default("accent") }).strict(),
                  z.object({ kind: z.literal("circle"), at: bleed, colour: role.default("accent") }).strict(),
                  z.object({ kind: z.literal("repeat"), text: line(28).describe("One phrase set again and again down its place, each line fainter: type as the ground."), at: place, rows: z.number().int().min(3).max(8).default(5), align: z.enum(["left", "center"]).default("center"), colour: role.default("ink") }).strict(),
                ]),
              )
              .min(1)
              .max(16)
              .describe("Drawn in this order: a panel before what stands on it, a repeat before the pack in front of it."),
            words: z.object({ at: place, align: z.enum(["left", "center"]).default("left"), colour: role.optional() }).strict().describe("The place type_set fills with the approved headline and subline. Keep it well clear of every pack."),
            logo: z.object({ x: z.number().min(0).max(0.88), top: z.number().min(0).max(0.95), width: z.number().min(0.12).max(0.5).default(0.26), height: z.number().min(0.03).max(0.14).default(0.07) }).strict().describe("The place of the brand's logo."),
          })
          .strict()
          .optional()
          .describe("A remake: the structure of the idea's own reference."),
      },
      writes: true,
      needsRules: true,
      handler: ({ fromId, bg, ink, accent, items, facts, products, family, subFamily, composition, ...rest }) =>
        pixels.layout({
          ...rest,
          ...(fromId ? { fromId } : {}),
          ...(bg ? { bg } : {}),
          ...(ink ? { ink } : {}),
          ...(accent ? { accent } : {}),
          ...(items ? { items: JSON.parse(JSON.stringify(items)) } : {}),
          ...(facts ? { facts } : {}),
          ...(products ? { products } : {}),
          ...(family ? { family } : {}),
          ...(subFamily ? { subFamily } : {}),
          ...(composition ? { composition: JSON.parse(JSON.stringify(composition)) } : {}),
        }),
    }),
    defineTool({
      name: "skeleton_make",
      description:
        "Makes a skeleton: the real pack, cut from the product's pack photo, on a blank 4:5 canvas at its true proportions. Free. Use it before every v2 draft of a product that has a pack photo (and in v1 or v3 when locking a pack or combining more than four photos), and give its picture id to render_submit as fromId: a model keeps what is already in its picture, so the pack's shape is right by construction. Name the clean pack photo (for example, pack-2) to use in skeleton_make and in references, so pack checks and repairs use the same photo. Each draft of an idea needs its own skeleton, with another place, scale or crop. Give either one pack (height, cx, base, count) or a plan with each pack's place, side and small turn, and flat shapes for a surface. Leave clear stage round each thing, a third of a pack's width or more: the model draws things a little larger than the skeleton, and a pack that touches its neighbour or its food cannot be measured alone. Only a skeleton made from a plan can be reprinted later. The pack photo needs a plain backdrop or its own transparency. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        ideaId: id,
        bg: colour.optional().describe("The canvas colour as RRGGBB: the stage of the scene. Needed without a plan."),
        height: z.number().min(0.05).max(1).default(0.5).describe("The pack's height as a share of the canvas height."),
        cx: fraction.default(0.5).describe("The pack's centre, as a share of the width."),
        base: fraction.default(0.9).describe("Where the pack's base is, as a share of the height."),
        pack: z.string().regex(/^pack-\d{1,2}$/).optional().describe('The pack photo to use by name, for example "pack-2". Leave it out to use the first pack photo.'),
        count: z.number().int().min(1).max(6).default(1),
        gap: z.number().min(0).max(2).default(0.18).describe("The gap between packs, as a share of one pack's width."),
        plan: plan
          .optional()
          .describe(
            'Each pack at its own place. cx, base and height are shares of the canvas; side is up, L or R (lying); rot is a small turn in degrees. A product may be another real photo of this product in place of the pack: photo "food-2" or "prop-1" (a real slice of each flavour, a real prop), cut from its plain backdrop. A product with no pack photo (a cake, a dish) is built from such photos alone: every item names one.',
          ),
        vary: z
          .object({ regions: z.array(box).min(1).max(6), seed: z.number().int().min(0).max(100000).default(7) })
          .strict()
          .optional()
          .describe("With a plan of two or more packs that show food through a window: the food areas in the pack photo (x0,y0,x1,y1 in pixels). Each pack then gets its own arrangement of the real food, so a row is not the same pack copied."),
        box: box.optional().describe("x0,y0,x1,y1 of the pack in the pack photo, in pixels. Leave it out and the studio finds it."),
        cutout: cutout.optional().describe("Tuning for a pack photo whose backdrop is not found with the defaults."),
      },
      writes: true,
      needsRules: true,
      handler: ({ batchId, ideaId, pack, plan: layout, vary, bg, box: packBox, cutout: tuning, ...one }) =>
        pixels.skeleton({
          batchId,
          ideaId,
          ...(pack ? { pack } : {}),
          placement: { ...(layout ? { plan: layout, ...(vary ? { vary } : {}) } : { ...one, bg }), ...(packBox ? { box: packBox } : {}), ...(tuning ? { cutout: tuning } : {}) },
        }),
    }),
    defineTool({
      name: "pack_check",
      description:
        "Measures whether the pack in a picture is as tall and as wide as the real pack, within 2%. Free. Run it on every draft and every final that shows the pack of a product with a pack photo: the batch does not move on without it. A v3 draft or final whose pack is named only in its concept rough still needs a check; if the picture shows no pack, send noPack:true instead. For a skeleton-based picture, a plan item with its own photo uses that photo; an unnamed pack item uses the skeleton's default pack photo. A simple skeleton uses the photo named in skeleton_make, or the first pack photo on an older skeleton with no name. A plan with no pack item uses the pack photo named in its render. Without a skeleton, it is the pack photo the render named, or the first pack photo. In a picture with two different packs, name the pack photo of the pack you measure. The pack needs a plain stage of one colour round it, apart from every other pack and thing, and seen from the front: a pack that touches another, or lies in steep perspective, cannot be measured. When it stands on something, give a box that ends at its base (for skeleton-based pictures, pack_check auto-bounds from the skeleton when box is omitted; on any picture, a full-width surface bleed is refused instead of saving a false D11). When it is turned in the plane (it lies on the stage at an angle), send tilted. A fail is saved on the picture as D11, and only a later pass of this tool on the same pack of the same picture clears it. A picture with more than one pack: measure each, with its pack number. A normal measure is a job: pixel_status gives the result. noPack saves the result at once and needs no pixel_status call.",
      input: {
        batchId: id,
        imageId,
        noPack: z.literal(true).optional().describe("Only for a v3 draft or final whose pack came only from its concept rough and whose picture shows no pack: says so instead of measuring."),
        photo: z.string().regex(/^pack-\d{1,2}$/).optional().describe("The pack photo of the pack you measure, when the picture shows more than one pack photo."),
        at: z.tuple([px, px]).optional().describe("X,Y of a point inside the pack, in pixels of the picture. Required unless noPack:true."),
        bg: colour.optional().describe("The stage colour as RRGGBB. Required unless noPack:true."),
        sideways: z.boolean().default(false).describe("The pack lies on its side. Defaults to false for a normal measure; noPack:true does not need it."),
        tilted: z.boolean().default(false).describe("The pack is turned in the plane, for example it lies on the stage at 20 degrees. The tool turns it upright before the measure."),
        box: box.optional().describe("X0,Y0,X1,Y1 in pixels, for a pack that stands on something: a box round the pack with plain stage on its other sides, ending at the pack's base. The measure then stops at the base, so set it within a few pixels."),
        pack: packNumber.optional().describe(packCheckNumberDescription),
        item: packNumber.optional().describe("The place of this pack in the skeleton plan's products, 1 for the first; needed only when two packs of the plan use the same pack photo with different crops."),
      },
      writes: true,
      handler: ({ box: around, photo, pack, item, noPack, at, bg, ...input }) => pixels.packCheck({
        ...input,
        ...(noPack !== undefined ? { noPack } : {}),
        ...(at !== undefined ? { at } : {}),
        ...(bg !== undefined ? { bg } : {}),
        ...(pack !== undefined ? { pack } : {}),
        ...(around ? { box: around } : {}),
        ...(photo !== undefined ? { photo } : {}),
        ...(item !== undefined ? { item } : {}),
      }),
    }),
    defineTool({
      name: "cap_check",
      description:
        "Measures whether the cap, lid or neck of a bottle or jar sits on the centre of its body, within 1% of the body width. Free. Run it on every draft and every final of a bottle or a jar: a final is a new picture, so measure it again. The bottle must stand on a plain stage that is lighter than it. A fail is saved on the picture as D11, and only a later pass on the same bottle clears it. A picture with more than one bottle: measure each, with its pack number. The reply is a job: pixel_status gives the measure.",
      input: {
        batchId: id,
        imageId,
        box: box.describe("X0,Y0,X1,Y1 in pixels: the bottle with some plain stage on both sides, ending at its base above any contact shadow."),
        split: px.describe("Y in pixels: the first row below the cap and the neck (the top of any shoulder)."),
        pack: defaultPackNumber.describe(packNumberDescription),
      },
      writes: true,
      handler: (input) => pixels.capCheck(input),
    }),
    defineTool({
      name: "pick_check",
      description:
        "Measures whether a full-size final (or its repair) kept the scene, product placement, props, backdrop and crop of the draft the owner picked (<= 5% changed area and >= 0.85 correlation). Free. Run it on every bare final (and after any repair of a final), before photo_finish. A fail is saved on the picture as D12, and only a later pass on the same picture clears it. In a client batch D12 rejects the final; in an outreach batch it warns the owner beside the ad. The reply is a job: pixel_status gives the measure.",
      input: {
        batchId: id,
        imageId: id.describe("A final, or a repair of a final."),
      },
      writes: true,
      handler: (input) => pixels.pickCheck(input),
    }),
    defineTool({
      name: "product_reprint",
      description:
        "Puts the real print of the pack photo back on each pack of a picture that was built round a plan skeleton. Free. Use it when the model smeared small print (D9) but kept the pack's place and shape. It only works on a plan built round the default pack photo; repair a picture whose plan items name photos with product_swap. It makes a new picture that stands for the old one: check it again with checks_save and pack_check. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        imageId,
        face: box.describe("x0,y0,x1,y1 of the printed face in the pack photo: below the cap and the top folds, inside the edges."),
      },
      writes: true,
      needsRules: true,
      handler: (input) => pixels.reprint(input),
    }),
    defineTool({
      name: "product_swap",
      description:
        "Replaces the drawn pack in a picture with the real one from the pack photo. Free. Use it to repair a picked draft or a final whose pack has the wrong shape (D11) on a plain stage. It makes a new picture that stands for the old one: check it again with checks_save and pack_check. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        imageId,
        old: box.describe("x0,x1,top,base of the drawn pack in the picture, in pixels."),
        photo: z.string().regex(/^pack-\d{1,2}$/).optional().describe("The pack photo of the pack you measure, when the picture shows more than one pack photo."),
        pack: packNumber.optional().describe(packNumberDescription),
        item: packNumber.optional().describe("The place of this pack in the skeleton plan's products, 1 for the first; needed only when two packs of the plan use the same pack photo with different crops."),
        scale: z.number().positive().max(20).optional().describe("Paste at this scale instead of fitting the old pack."),
        cx: px.optional().describe("The centre x of the pasted pack. Default: the centre of the old one."),
        lowerOnly: z.boolean().default(false).describe("Keep the scene above the label: for an open jar."),
        bandTop: px.optional().describe("With lowerOnly: y of the label's top band in the pack photo."),
      },
      writes: true,
      needsRules: true,
      handler: ({ scale, cx, bandTop, photo, pack, item, ...input }) =>
        pixels.swap({
          ...input,
          ...(photo !== undefined ? { photo } : {}),
          ...(pack !== undefined ? { pack } : {}),
          ...(item !== undefined ? { item } : {}),
          ...(scale !== undefined ? { scale } : {}),
          ...(cx !== undefined ? { cx } : {}),
          ...(bandTop !== undefined ? { bandTop } : {}),
        }),
    }),
    defineTool({
      name: "photo_finish",
      description:
        "Gives a draft or a final the finish of a real camera: tone, a little softness, halation, lens fall-off and grain. Free. Run it on every v2 draft (after any product_reprint and before type_set) so drafts look photographed rather than raw AI, and on every final (after its checks pass, before type_set); a batch is finished only when each final has it. The same picture gets the same grain each time. Name the logo's box in sharp so it stays crisp, and the brand's colours in keep so they stay exact. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        imageId: id.describe("A draft or a final, or a reprint or swap of one."),
        strength: z.number().min(0).max(2).default(1).describe("0 is no change, 1 is the tuned look."),
        sharp: z.array(z.tuple([fraction, fraction, fraction, fraction])).max(6).default([]).describe("Boxes to keep crisp, as shares of the picture: x0,y0,x1,y1. The logo, and small print."),
        keep: z.array(colour).max(6).default([]).describe("Brand colours as RRGGBB that tone and halation leave exact."),
      },
      writes: true,
      needsRules: true,
      handler: (input) => pixels.finish(input),
    }),
    defineTool({
      name: "food_crop",
      description:
        "Cuts the food out of a picture and puts it beside the brand's own photo of that food, at one height. Free. Use it on every picture that shows food, then look at the two halves: food whose shape, colour or surface differs from the real thing is D2 in checks_save. The reply is a job: pixel_status gives the picture.",
      input: {
        batchId: id,
        imageId,
        box: box.describe("X0,Y0,X1,Y1 of the food in the picture, in pixels."),
        photo: z.number().int().min(1).max(20).default(1).describe("Which of the product's food photos to compare with: 1 is the first."),
      },
      writes: true,
      handler: (input) => pixels.foodCrop(input),
    }),
    defineTool({
      name: "type_set",
      description:
        "Sets the words the owner approved, and the brand's real logo, on a draft or a final of a batch with words (v2 or v3), in the brand's own font. In a concept ad (v3) the words stand where the direction says (flush left, flush right, or a band at the top with the words on its left), and the logo heads the column on its edge unless you give logoX. Free. The words come from copy_approve: you cannot type them here. Run it on every draft before the owner sees it, and on every final after photo_finish; a draft or a final without it does not count. On a final give the batch and the picture only: the studio sets the words and the logo exactly as they stand on the draft the owner picked (the same place, size, colour, font and logo), and what you give for those is not used. If the tool stops on a final, the final differs from the picked draft there: make the final again from the same draft, and tell the owner if it stops again. Set it again after a repair, or after the owner changes the words. The tool stops when the words do not fit, sit too close to an edge, the logo or the product, or run over a sharp colour or shadow edge: move the area, or render the backdrop under the words as one plain tone. Use ' | ' in the approved headline to break lines; keep one logo size and place, and one headline top, on every ad of the batch. It makes a new picture; read it with pixel_status, look at it at phone size, and save that look with checks_save under the new picture's id: the blind critic ranks, and the owner picks, the picture with its words.",
      input: {
        batchId: id,
        imageId: id.describe("A draft or a final of this batch, or a repair of one."),
        area: z.tuple([fraction, fraction, fraction, fraction]).optional().describe("x0,y0,x1,y1 of the text block, as shares of the picture. Keep 4% or more to each edge. Needed on a draft; not used on a final, which takes the place of its picked draft."),
        family: z.string().min(1).max(60).optional().describe("The font family, one saved with font_save. Default: the brand kit's first font."),
        weight: z.number().int().min(100).max(1000).default(800).describe("The headline weight. The studio uses the nearest saved file."),
        subFamily: z.string().min(1).max(60).optional().describe("The font family of the subline, one saved with font_save, when the brand sets its small words in a second face. Default: the headline family."),
        subWeight: z.number().int().min(300).max(1000).default(500).describe("The subline weight: one lighter than the headline, never Light (default 500 Medium for phone legibility)."),
        colour: colour.default("000000").describe("The colour of the words as RRGGBB, from the brand palette."),
        align: z.enum(["left", "right", "center"]).default("left"),
        case: z.enum(["asis", "upper"]).default("upper").describe("upper: the headline in capitals (the poster style). asis for a soft display serif."),
        subCase: z.enum(["asis", "upper"]).default("asis"),
        leading: z.number().min(0.8).max(2).default(1.05),
        subRatio: z.number().min(0.2).max(1).default(0.46).describe("The subline size as a share of the headline size: 0.44 to 0.50."),
        gap: z.number().min(0).max(2).default(0.45).describe("Gap between headline and subline as a share of headline size (0.45+ keeps breathing room)."),
        minHead: z.number().min(0).max(0.5).optional().describe("The tool stops when the headline is smaller than this share of the picture height (defaults to 0.06 on v2 and 0.05 on v3)."),
        productTop: z.number().min(0.01).max(1).optional().describe("The product's top edge as a share of the height: the words end 4% or more above it."),
        accent: z.string().max(120).optional().describe("Headline words set in the accent colour: one key phrase, on one ad of a batch at most."),
        accentColour: colour.optional(),
        logo: z.boolean().default(true).describe("Draw the brand's saved logo above the words."),
        logoWidth: z.number().min(0.02).max(1).default(0.25),
        logoTop: z.number().min(0).max(0.9).default(0.045),
        logoX: fraction.optional().describe("The logo's left edge as a share of the width. Default: centred. Give the text column's left edge so the logo heads the words."),
        logoColour: colour.optional().describe("A one-colour version of the logo: a light one for a dark picture."),
        footnoteAlign: z.enum(["left", "right"]).optional(),
        footnoteY: z.number().min(0.5).max(0.99).optional(),
      },
      writes: true,
      needsRules: true,
      handler: ({ batchId, imageId, family, weight, subFamily, subWeight, logo, accent, accentColour, logoX, logoColour, productTop, footnoteAlign, footnoteY, logoWidth, logoTop, ...layout }) =>
        pixels.typeSet({
          batchId,
          imageId,
          ...(family ? { family } : {}),
          weight,
          ...(subFamily ? { subFamily } : {}),
          ...(subWeight ? { subWeight } : {}),
          logo,
          layout: {
            ...layout,
            ...(logo ? { logoWidth, logoTop, ...(logoX !== undefined ? { logoX } : {}), ...(logoColour ? { logoColour } : {}) } : {}),
            ...(accent ? { accent, accentColour } : {}),
            ...(productTop !== undefined ? { productTop } : {}),
            ...(footnoteAlign ? { footnoteAlign } : {}),
            ...(footnoteY !== undefined ? { footnoteY } : {}),
          },
        }),
    }),
    defineTool({
      name: "logo_set",
      description:
        "Sets the brand's real logo on a v1 draft or final with no words. Free. Run it on every v1 draft before the owner sees it so he judges a finished poster ad, and on every v1 final after photo_finish. On a final, the studio repeats the picked draft's exact logo placement automatically.",
      input: {
        batchId: id,
        imageId: id.describe("A v1 draft or final of this batch, or a repair of one."),
        logoWidth: z.number().min(0.02).max(1).default(0.25).describe("The logo width as a share of the picture width."),
        logoTop: z.number().min(0).max(0.9).default(0.045).describe("The logo top edge as a share of the picture height (at least 0.04)."),
        logoX: fraction.optional().describe("The logo's left edge as a share of the width. Default: optically centred."),
        logoColour: colour.optional().describe("A one-colour version of the logo as RRGGBB: a light one for a dark picture."),
      },
      writes: true,
      needsRules: true,
      handler: ({ batchId, imageId, logoWidth, logoTop, logoX, logoColour }) =>
        pixels.logoSet({
          batchId,
          imageId,
          logoWidth,
          logoTop,
          ...(logoX !== undefined ? { logoX } : {}),
          ...(logoColour ? { logoColour } : {}),
        }),
    }),
    defineTool({
      name: "food_grade",
      description:
        "Moves the colour of the food in a picture toward a real close-up photo of the same food. Free. Use it when real food looks pale or flat beside the brand's own close-up. Only colour moves: texture and shape stay, and the colour never goes past the real photo. It makes a new picture that stands for the old one: check it again.",
      input: {
        batchId: id,
        imageId,
        regions: z.array(box).min(1).max(8).describe("Where the food shows in the picture: x0,y0,x1,y1 in pixels, one for each food area."),
        photo: z.number().int().min(1).max(20).default(1).describe("Which of the product's food photos is the close-up: 1 is the first."),
        refBox: box.describe("x0,y0,x1,y1 of a patch of the close-up that is all food, in pixels."),
        strength: fraction.default(0.8),
        refBg: z.tuple([z.number().int().min(0).max(255), z.number().int().min(0).max(255), z.number().int().min(0).max(255)]).optional().describe("R,G,B of the close-up's plain backdrop, which is not counted as food."),
        satMin: fraction.optional().describe("Lower it for pale food."),
        dist: z.number().min(0).max(255).optional().describe("Lower it for pale food."),
      },
      writes: true,
      needsRules: true,
      handler: ({ refBg, satMin, dist, ...input }) => pixels.foodGrade({ ...input, ...(refBg ? { refBg } : {}), ...(satMin !== undefined ? { satMin } : {}), ...(dist !== undefined ? { dist } : {}) }),
    }),
    defineTool({
      name: "product_relight",
      description:
        "Makes a pasted pack take the scene's light, so it does not look pasted: shade on the side away from the light, bounce light from the floor colour, and a contact shadow where the pack meets the floor. Free. Use it after product_swap or on a picture where the pack looks cut out. It makes a new picture that stands for the old one: check it again.",
      input: {
        batchId: id,
        imageId,
        box: box.describe("x0,x1,top,base of the pack in the picture, in pixels."),
        light: z.enum(["left", "right"]).describe("The side the light comes from. A shadow that falls left means light from the right."),
        floor: z.tuple([z.number().int().min(0).max(255), z.number().int().min(0).max(255), z.number().int().min(0).max(255)]).describe("R,G,B of the surface the pack stands on."),
        shade: z.number().min(0).max(0.6).default(0.3),
        contact: fraction.default(0.55),
      },
      writes: true,
      needsRules: true,
      handler: (input) => pixels.relight(input),
    }),
    defineTool({
      name: "box_print",
      description:
        "Puts the printed words of a boxed product (a cake box, a carton) back from the real pack photo, crisp and at the box's own angle. Free. Use it on a final whose small print the model smeared (D9); the picture must show the printed face at an angle near the pack photo's. Product, light and shadow are not touched. It makes a new picture that stands for the old one: check it again at full size beside the pack photo.",
      input: {
        batchId: id,
        imageId,
        face: box.describe("x0,y0,x1,y1 of the printed face in the pack photo, in pixels."),
        blocks: z
          .array(
            z
              .object({
                box: box.describe("x0,y0,x1,y1 of one block of print in the pack photo."),
                thr: z.tuple([fraction, fraction, z.number().min(0).max(5)]).optional().describe("The ink threshold [low, high, blur]. Default [0.40, 0.60, 0.6]; condensed capitals need a tighter cut."),
                ink_rel: z.number().gt(0).max(1).optional(),
                xmin: px.optional(),
              })
              .strict(),
          )
          .min(1)
          .max(12),
      },
      writes: true,
      needsRules: true,
      handler: (input) => pixels.boxPrint(input),
    }),
    defineTool({
      name: "photo_exposure",
      description:
        "Adjusts whole-picture exposure evenly with a soft highlight roll-off (like a camera exposure dial) or measures a product front's brightness against a picked draft. Free. Ported from a11-adgen exposure.py. Never brighten only the product face in code (it looks pasted in); use this to lift or lower the whole frame before photo_finish.",
      input: {
        batchId: id,
        imageId,
        gain: z.number().min(0.5).max(1.8).optional().describe("Whole-picture exposure multiplier (e.g. 1.07). Omit when using measure."),
        shoulder: z.number().min(0.3).max(0.99).optional().describe("Luminance where highlight roll-off starts (default 0.72)."),
        measure: box.optional().describe("X0,Y0,X1,Y1 of a product front in this picture to compare brightness against refImageId."),
        refImageId: id.optional().describe("The picked draft to compare brightness against when using measure."),
        refBox: box.optional().describe("X0,Y0,X1,Y1 of the same product front in refImageId."),
      },
      writes: true,
      needsRules: true,
      handler: ({ gain, shoulder, measure, refImageId, refBox, ...input }) =>
        pixels.exposure({
          ...input,
          ...(gain !== undefined ? { gain } : {}),
          ...(shoulder !== undefined ? { shoulder } : {}),
          ...(measure !== undefined ? { measure } : {}),
          ...(refImageId !== undefined ? { refImageId } : {}),
          ...(refBox !== undefined ? { refBox } : {}),
        }),
    }),
    defineTool({
      name: "shape_fix",
      description:
        "Measures a front-on product's H/W aspect ratio against the saved packshot and fixes 1-8% width/height drift cleanly in code (refuses >8% drift so you re-render instead). Free. Ported from a11-adgen shape_fix.py. Run before label_transfer and photo_finish when a bottle/pouch/box drifted slightly wider or taller.",
      input: {
        batchId: id,
        imageId,
        body: colour.describe("The product body's plain label colour as RRGGBB."),
        at: point.describe("X,Y point on the plain label colour in the render, in pixels."),
        packAt: point.describe("X,Y point on the plain label colour in the saved packshot, in pixels."),
        photo: photoName.optional().describe('Which saved product photo to match, e.g. "pack-2". Default: the skeleton\'s pack photo.'),
        pack: z.number().int().min(1).max(20).optional().describe("1-based pack photo number when photo is omitted."),
        item: z.number().int().min(1).max(12).optional().describe("Which item of the skeleton plan (1-based)."),
        capH: z.number().gt(0).max(2).optional().describe("Cap height / body width ratio from the packshot, to also match cap width."),
        tolerance: z.number().min(0).max(0.1).optional().describe("Relative H/W difference that needs no fix (default 0.01)."),
        maxChange: z.number().gt(0).max(0.25).optional().describe("Maximum drift to fix before refusing (default 0.08)."),
      },
      writes: true,
      needsRules: true,
      handler: ({ photo, pack, item, capH, tolerance, maxChange, ...input }) =>
        pixels.shapeFix({
          ...input,
          ...(photo !== undefined ? { photo } : {}),
          ...(pack !== undefined ? { pack } : {}),
          ...(item !== undefined ? { item } : {}),
          ...(capH !== undefined ? { capH } : {}),
          ...(tolerance !== undefined ? { tolerance } : {}),
          ...(maxChange !== undefined ? { maxChange } : {}),
        }),
    }),
    defineTool({
      name: "label_transfer",
      description:
        "Transfers crisp ink from the saved front-on packshot onto a glossy or rounded product's front label while keeping the scene's light, specular highlight and shadows. Free. Ported from a11-adgen label_transfer.py. Use after shape_fix and before photo_finish when the model softened small label print.",
      input: {
        batchId: id,
        imageId,
        body: colour.describe("The product body's plain label colour as RRGGBB."),
        at: point.describe("X,Y point on the plain label colour in the render, in pixels."),
        packAt: point.describe("X,Y point on the plain label colour in the saved packshot, in pixels."),
        photo: photoName.optional().describe('Which saved product photo to read ink from, e.g. "pack-2". Default: the skeleton\'s pack photo.'),
        pack: z.number().int().min(1).max(20).optional().describe("1-based pack photo number when photo is omitted."),
        item: z.number().int().min(1).max(12).optional().describe("Which item of the skeleton plan (1-based)."),
        inset: z.tuple([fraction, fraction, fraction, fraction]).optional().describe("Label box inside the body [left,top,right,bottom] as shares of body width (default [0.07,0.10,0.07,0.07])."),
        minScore: z.number().min(0).max(1).optional().describe("Minimum ink alignment score required to apply (default 0.35)."),
        lightPrint: z.boolean().optional().describe("Also transfer sharp light print away from dark ink; only when the packshot has no sharp glare on the label."),
      },
      writes: true,
      needsRules: true,
      handler: ({ photo, pack, item, inset, minScore, lightPrint, ...input }) =>
        pixels.labelTransfer({
          ...input,
          ...(photo !== undefined ? { photo } : {}),
          ...(pack !== undefined ? { pack } : {}),
          ...(item !== undefined ? { item } : {}),
          ...(inset !== undefined ? { inset } : {}),
          ...(minScore !== undefined ? { minScore } : {}),
          ...(lightPrint !== undefined ? { lightPrint } : {}),
        }),
    }),
    defineTool({
      name: "lock_measure",
      description:
        "Measures a render's four product sides (left, right, top, base) against its product-lock skeleton and refuses geometry drift beyond tolerance (default 1%). Free. Ported from a11-adgen lock_measure.py.",
      input: {
        batchId: id,
        imageId,
        lockImageId: id.describe("The product-lock skeleton image ID the render was made from."),
        maskImageId: id.optional().describe("Grey PNG mask image ID (white = product). Omit if using blackImageId + whiteImageId."),
        blackImageId: id.optional().describe("Same product placement rendered with bg='000000' and surface/props omitted (paired with whiteImageId; call skeleton for free at draft or final stage)."),
        whiteImageId: id.optional().describe("Same product placement rendered with bg='FFFFFF' and surface/props omitted (paired with blackImageId; call skeleton for free at draft or final stage)."),
        tol: z.number().gt(0).lt(0.2).optional().describe("Max relative width/height drift (default 0.01 = 1%)."),
        band: z.number().min(0.05).max(0.5).optional().describe("Edge-matching band share (default 0.15)."),
        search: z.number().min(0.01).max(0.2).optional().describe("Max side shift search share (default 0.06)."),
      },
      writes: true,
      needsRules: true,
      handler: ({ maskImageId, blackImageId, whiteImageId, tol, band, search, ...input }) =>
        pixels.lockMeasure({
          ...input,
          ...(maskImageId !== undefined ? { maskImageId } : {}),
          ...(blackImageId !== undefined ? { blackImageId } : {}),
          ...(whiteImageId !== undefined ? { whiteImageId } : {}),
          ...(tol !== undefined ? { tol } : {}),
          ...(band !== undefined ? { band } : {}),
          ...(search !== undefined ? { search } : {}),
        }),
    }),
    defineTool({
      name: "print_patch",
      description:
        "Restores real small print, badges, or seals from the product-lock skeleton onto a rendered pack without replacing the whole face or losing scene light. Free. Ported from a11-adgen print_patch.py.",
      input: {
        batchId: id,
        imageId,
        skeletonImageId: id.describe("The product-lock skeleton image ID carrying the real print."),
        mode: z.enum(["disc", "ink"]).describe("'disc' for round badges/seals; 'ink' for small text blocks."),
        box: box.optional().describe("X0,Y0,X1,Y1 in pixels round the badge or text block."),
        maskImageId: id.optional().describe("Optional grey PNG mask image ID for ink mode."),
        occluderImageId: id.optional().describe("Optional grey PNG mask of foreground objects overlapping a disc badge."),
        search: z.number().int().min(0).max(60).optional().describe("Pixel alignment search radius."),
      },
      writes: true,
      needsRules: true,
      handler: ({ box: region, maskImageId, occluderImageId, search, ...input }) =>
        pixels.printPatch({
          ...input,
          ...(region !== undefined ? { box: region } : {}),
          ...(maskImageId !== undefined ? { maskImageId } : {}),
          ...(occluderImageId !== undefined ? { occluderImageId } : {}),
          ...(search !== undefined ? { search } : {}),
        }),
    }),
    defineTool({
      name: "paper_clean",
      description:
        "Removes grey clouds and ink halos from matte card/paper pack faces while preserving broad scene lighting and fine paper grain. Free. Ported from a11-adgen paper_clean.py.",
      input: {
        batchId: id,
        imageId,
        faceImageId: id.optional().describe("Grey PNG mask image ID of the pack face (white = pack face)."),
        faceBox: box.optional().describe("X0,Y0,X1,Y1 rectangle of the pack face in pixels (alternative to faceImageId)."),
        mode: z.enum(["poly", "blocks"]).describe("'poly' cleans the whole face except keeps; 'blocks' cleans named text boxes."),
        boxes: z.array(box).max(12).optional().describe("blocks mode: X0,Y0,X1,Y1 round each text block."),
        keeps: z.array(box).max(12).optional().describe("poly mode: X0,Y0,X1,Y1 areas to leave untouched."),
      },
      writes: true,
      needsRules: true,
      handler: ({ faceImageId, faceBox, boxes, keeps, ...input }) =>
        pixels.paperClean({
          ...input,
          ...(faceImageId !== undefined ? { faceImageId } : {}),
          ...(faceBox !== undefined ? { faceBox } : {}),
          ...(boxes !== undefined ? { boxes } : {}),
          ...(keeps !== undefined ? { keeps } : {}),
        }),
    }),
    defineTool({
      name: "detail_merge",
      description:
        "Keeps the owner-picked draft's exact light, colour, and mood while transferring fine detail under sigma px from a high-resolution final. Free. Ported from a11-adgen detail_merge.py.",
      input: {
        batchId: id,
        draftImageId: id.describe("The owner-picked draft image ID whose light and mood are kept."),
        finalImageId: id.describe("The high-resolution final image ID whose fine detail is merged."),
        sigma: z.number().min(0.5).max(20).optional().describe("Detail scale in pixels (default 3.0)."),
        draftOnlyImageId: id.optional().describe("Optional grey PNG mask (white = take draft only)."),
      },
      writes: true,
      needsRules: true,
      handler: ({ sigma, draftOnlyImageId, ...input }) =>
        pixels.detailMerge({
          ...input,
          ...(sigma !== undefined ? { sigma } : {}),
          ...(draftOnlyImageId !== undefined ? { draftOnlyImageId } : {}),
        }),
    }),
    defineTool({
      name: "patch_merge",
      description:
        "Keeps a real base photo intact and blends only approved changed regions (boxes or ellipses) from a render with alignment and feathering. Free. Ported from a11-adgen patch_merge.py.",
      input: {
        batchId: id,
        baseImageId: id.optional().describe("Batch image ID (skeleton, draft, final, or repair) to preserve outside the patches."),
        basePhoto: photoName.optional().describe('Saved product photo name (e.g. "pack-1", "prop-1") to preserve outside the patches.'),
        renderImageId: id.describe("The render image ID to take changed patches from."),
        boxes: z.array(box).max(12).optional().describe("X0,Y0,X1,Y1 rectangular areas to take from renderImageId."),
        ellipses: z.array(box).max(12).optional().describe("X0,Y0,X1,Y1 oval areas to take from renderImageId."),
        feather: z.number().min(0).max(60).optional().describe("Gaussian blur of patch edges in px (default 9)."),
        search: z.number().int().min(0).max(40).optional().describe("Max alignment shift in px (default 6)."),
        maxDiff: z.number().gt(0).max(100).optional().describe("Max mean grey diff outside patches before refusing (default 20)."),
      },
      writes: true,
      needsRules: true,
      handler: ({ baseImageId, basePhoto, boxes, ellipses, feather, search, maxDiff, ...input }) =>
        pixels.patchMerge({
          ...input,
          ...(baseImageId !== undefined ? { baseImageId } : {}),
          ...(basePhoto !== undefined ? { basePhoto } : {}),
          ...(boxes !== undefined ? { boxes } : {}),
          ...(ellipses !== undefined ? { ellipses } : {}),
          ...(feather !== undefined ? { feather } : {}),
          ...(search !== undefined ? { search } : {}),
          ...(maxDiff !== undefined ? { maxDiff } : {}),
        }),
    }),
    defineTool({
      name: "tone_match",
      description:
        "Matches a rendered region's colour to a real reference photo while preserving scene lighting structure. Free. Ported from a11-adgen tone_match.py.",
      input: {
        batchId: id,
        imageId,
        refPhoto: photoName.optional().describe('Saved product photo name to sample colour from (e.g. "pack-1", "food-1").'),
        refImageId: id.optional().describe("Alternative batch image ID to sample colour from."),
        refBox: box.describe("X0,Y0,X1,Y1 colour sample box inside the reference photo."),
        maskImageId: id.optional().describe("Grey PNG mask image ID of the region to recolour."),
        box: box.optional().describe("X0,Y0,X1,Y1 region box in the render (paired with hue)."),
        hue: z.tuple([z.number().int().min(0).max(179), z.number().int().min(0).max(179)]).optional().describe("[lo, hi] OpenCV hue range (0-179) inside box."),
      },
      writes: true,
      needsRules: true,
      handler: ({ refPhoto, refImageId, maskImageId, box: region, hue, ...input }) =>
        pixels.toneMatch({
          ...input,
          ...(refPhoto !== undefined ? { refPhoto } : {}),
          ...(refImageId !== undefined ? { refImageId } : {}),
          ...(maskImageId !== undefined ? { maskImageId } : {}),
          ...(region !== undefined ? { box: region } : {}),
          ...(hue !== undefined ? { hue } : {}),
        }),
    }),
    defineTool({
      name: "pixel_status",
      description:
        "Reads a pixel job. Free. While the tool works the status is queued: read again in a few seconds. When it is done the reply has what the tool measured, or the picture it made with a link that opens it for a few minutes.",
      input: { batchId: id, jobId: id },
      writes: true,
      handler: ({ batchId, jobId }) => pixels.status(batchId, jobId),
    }),
  ];
}
