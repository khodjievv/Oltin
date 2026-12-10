# Cascade House: free fly-through test in Google Flow

Goal: 5 short clips that join into one flight. Garden → through the glass doors → hall → living room → kitchen → bedroom → terrace with the mountains.
Cost: Google Flow gives **50 free credits a day**. One "Lite"/"Fast" clip costs about 10–20 credits, so this takes 1–2 days of free credits.

Open https://labs.google/flow and sign in with your Google account. Make a new project called `Oltin – Cascade House`.
Set every video to **16:9 (landscape)**, **8 seconds**.

---

## Step 1. Make the 5 room pictures (images, not videos)

In Flow choose **Images** (Nano Banana / Imagen). For every picture **add `0-start-outside.jpg` from this folder as a reference image**, so the inside matches this house (glass walls, warm wood ceilings, mountains, the water wall).
Paste each prompt, generate, keep the best one and save it into this folder with the name shown.

**`1-hall.jpg`**
> Photorealistic interior photograph of the entrance hall of this exact modern villa. Double-height space, floor-to-ceiling glass on the left showing the three-storey waterfall wall and the green mountain valley outside, warm oak slatted ceiling, large pale travertine floor tiles, a floating oak staircase with glass railing, a round walnut console table with a vase of white flowers, soft daylight. Wide-angle 16mm lens, eye level, luxury real-estate photography, no people.

**`2-living.jpg`**
> Photorealistic interior photograph of the living room of this exact villa. White carved marble fireplace with a lit fire, a large round brass mirror above it, tray ceiling with warm hidden LED cove lighting and small recessed downlights, cream bouclé sofas and a walnut coffee table on a soft rug, floor-to-ceiling glass wall behind showing forest and misty mountains, oak floor. Wide-angle, eye level, warm late-afternoon light, luxury real-estate photography, no people.

**`3-kitchen.jpg`**
> Photorealistic interior photograph of the kitchen of this exact villa. White flat-panel cabinets, glass-front upper cabinets lit from inside, a long white Calacatta marble island with three leather bar stools, two large dandelion-style glass globe pendant lights above the island, brushed brass tap, oak floor, glass wall showing the garden and mountains. Wide-angle, eye level, bright soft daylight, luxury real-estate photography, no people.

**`4-bedroom.jpg`**
> Photorealistic interior photograph of the master bedroom on the top floor of this exact villa. Large low bed with linen bedding in sand and ivory tones, walnut headboard wall, a bench at the foot of the bed, sheer curtains, floor-to-ceiling glass with a balcony looking straight at green mountains and low clouds, warm oak ceiling. Wide-angle, eye level, golden-hour light, luxury real-estate photography, no people.

**`5-terrace.jpg`**
> Photorealistic photograph from the top-floor terrace of this exact villa at sunset. Glass railing, two outdoor lounge chairs, the waterfall wall falling to the stepped pool below, the stone stream garden, wooded valley and mountains glowing orange and pink. Wide-angle, eye level, luxury real-estate photography, no people.

---

## Step 2. Make the 5 flight clips (videos)

In Flow choose **Video → Frames to Video** (start frame + end frame). Use the **Lite** or **Fast** quality (cheaper; the free credits are enough).
Each clip **starts on the picture the last clip ended on**, so they join smoothly.

| Clip, save as | Start frame | End frame | Prompt |
|---|---|---|---|
| `clip1-arrive.mp4` | `0-start-outside.jpg` | `1-hall.jpg` | Smooth cinematic drone shot gliding low along the stone stream, rising over the stepped pool past the waterfall wall, flying straight through the open glass doors into the entrance hall. One continuous move, steady, no cuts, no people. |
| `clip2-living.mp4` | `1-hall.jpg` | `2-living.jpg` | Smooth gimbal shot gliding forward through the hall and turning gently right into the living room toward the marble fireplace and round brass mirror. One continuous move, steady, no cuts, no people. |
| `clip3-kitchen.mp4` | `2-living.jpg` | `3-kitchen.jpg` | Smooth gimbal shot moving past the sofas and turning left into the kitchen, ending in front of the marble island under the glass globe pendants. One continuous move, steady, no cuts, no people. |
| `clip4-bedroom.mp4` | `3-kitchen.jpg` | `4-bedroom.jpg` | Smooth shot gliding to the floating oak staircase, rising up the stairs to the top floor and into the master bedroom facing the mountain view. One continuous move, steady, no cuts, no people. |
| `clip5-terrace.mp4` | `4-bedroom.jpg` | `5-terrace.jpg` | Smooth shot gliding past the bed, through the open glass door onto the terrace, revealing the waterfall, the garden and the mountains at sunset. One continuous move, steady, no cuts, no people. |

Tips:
- If a clip looks wrong (walls bending, things appearing), just generate it again; you can try a few times.
- Turn **sound off** if Flow offers it; the site plays silently.
- Download each clip as **MP4** (the highest quality Flow offers) into this folder with the names above.

---

## Step 3. Tell Claudy

When the 5 clips are in this folder, say so. I join them into one smooth flight, make light versions for phones, and build the page where scrolling moves the camera, with the room names and m² appearing as you pass each room.
