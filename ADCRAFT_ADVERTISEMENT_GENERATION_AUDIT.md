# ADCRAFT AI — Advertisement Generation Workflow Audit & Implementation Readiness Report

**Project:** AdCraft AI  
**Repository:** `~/Desktop/project2/chatbot-ui`  
**Date:** November 25, 2026  
**Status:** Audit Completed — Implementation Awaiting Approval  
**Audit Author:** Senior AI & Software Architecture Specialist  

---

## 1. Executive Summary

AdCraft AI is branded and envisioned as an AI-powered advertising generation platform built on top of a Chatbot UI v2 fork (Next.js 14 App Router, Supabase, Google Gemini, and Stability AI).

This comprehensive audit investigated whether the repository currently supports the intended end-to-end advertisement-generation workflow:
> **Target Vision:** User inputs product info & pricing $\rightarrow$ uploads product photo & logo $\rightarrow$ Gemini generates structured copy $\rightarrow$ Stability AI generates background visual $\rightarrow$ system composites a finished advertisement $\rightarrow$ user previews $\rightarrow$ downloads finalized ad creative $\rightarrow$ persists to history.

### Core Audit Finding
**The current repository is an unspecialized conversational chat interface.**  
While individual building blocks exist (Google Gemini chat API route, Stability AI Ultra image-generation route, image uploads into chat attachments, and Supabase auth/storage), **there is currently NO end-to-end advertisement generation pipeline, NO structured ad copy schema, NO product-to-visual conditioning, and ZERO graphic composition or export capabilities.**

### Implementation Readiness Score: 35 / 100
* **Frontend Ad Generator Interface:** `NOT IMPLEMENTED` (0%)
* **Gemini Structured Ad Copy Generation:** `PARTIALLY IMPLEMENTED` (40% — raw chat route exists, but lacks structured prompt/JSON schema)
* **Stability AI Visual Generation:** `PARTIALLY IMPLEMENTED` (45% — raw text-to-image works, but no product conditioning, no aspect ratio parameter, returns inline data URI)
* **Product Identity Preservation:** `NOT IMPLEMENTED` (0% — Stability receives text prompt only, product photo is ignored)
* **Advertisement Composition & Graphic Rendering:** `NOT IMPLEMENTED` (0% — zero overlay, canvas, SVG, or rendering tools)
* **Preview & Download Layer:** `NOT IMPLEMENTED` (0% — no preview canvas or export mechanism)
* **Database & Asset Persistence:** `PARTIALLY IMPLEMENTED` (30% — standard chat history saves base64 in database; no campaign or creative asset storage)

---

## 2. Existing Advertisement-Generation Architecture

The repository architecture is organized around standard conversational chat entities:

```
[User Input in Chat Box]
          │
          ▼
[components/chat/chat-ui.tsx]
          │
          ▼
[use-chat-handler.tsx] ──> [handleHostedChat() in chat-helpers/index.ts]
                                      │
              ┌───────────────────────┴───────────────────────┐
              ▼                                               ▼
   If model === "google"                           If model === "stability"
   [app/api/chat/google/route.ts]                  [app/api/chat/stability/route.ts]
              │                                               │
              ▼                                               ▼
   Google Generative Language API                 Stability AI Ultra API
   (Conversational text response)                 (WebP base64 in JSON)
              │                                               │
              ▼                                               ▼
   [Chat Message Bubble: Text]                    [Chat Message Bubble: Markdown Image]
```

### Architectural Realities:
1. **Disconnected Execution:** Gemini and Stability AI operate as mutually exclusive chat models. A user cannot invoke both in one unified workflow.
2. **Generic Chat Abstraction:** There are no models, endpoints, or data structures for "Advertisements", "Campaigns", "Headlines", "Call-to-Action", or "Banners".
3. **Bloated Persistence:** Stability images are returned as raw Base64 data URIs (`data:image/webp;base64,...`) and stored directly into the PostgreSQL `messages.content` text column, consuming megabytes of database storage per image.

---

## 3. Frontend Entry Points

| Feature | Status | Location in Codebase | Findings |
| :--- | :--- | :--- | :--- |
| **Dedicated Ad Creation Page/Modal** | `NOT IMPLEMENTED` | N/A | No `/advertisement`, `/campaign`, or ad creation page exists. Only standard chat routes (`app/[locale]/[workspaceid]/chat/page.tsx`). |
| **Product Information Form** | `NOT IMPLEMENTED` | N/A | Users have no inputs for Product Name, Category, Description, or Unique Value Proposition. Everything must be manually typed into the generic chat input ([components/chat/chat-input.tsx](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/chat/chat-input.tsx)). |
| **Structured Pricing & Offer Inputs** | `NOT IMPLEMENTED` | N/A | No inputs for original price, discount price, promo codes, or badges. |
| **Target Audience & Tone Selectors** | `NOT IMPLEMENTED` | N/A | No selectors for demographic, industry, platform (Facebook, Instagram, LinkedIn, Display), or copywriting tone. |
| **Product Image & Logo Upload** | `PARTIALLY IMPLEMENTED` | [use-select-file-handler.tsx](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/chat/chat-hooks/use-select-file-handler.tsx#L48-L60) | Chat input allows uploading image files, but **only if the active model has `imageInput: true`**. Because Stability AI has `imageInput: false` ([lib/models/llm/stability-llm-list.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/lib/models/llm/stability-llm-list.ts#L12)), users **cannot attach images** when Stability is selected! |
| **Platform Aspect Ratio Selectors** | `NOT IMPLEMENTED` | N/A | No controls to select 1:1 (Square), 9:16 (Story/Reel), or 16:9 (Landscape Banner). |
| **Live Ad Preview Component** | `NOT IMPLEMENTED` | N/A | The only preview is standard markdown chat bubbles in [components/messages/message.tsx](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/messages/message.tsx). |
| **Ad Export & Download Button** | `NOT IMPLEMENTED` | N/A | No download button, no canvas exporter, and no file generator for finished ads. |

---

## 4. API Request Flow

### Current Request Pipeline:
1. **Frontend Call:** Handled by `handleHostedChat()` in [components/chat/chat-helpers/index.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/chat/chat-helpers/index.ts#L190-L247).
2. **Payload Structure:**
   ```json
   {
     "chatSettings": {
       "model": "gemini-2.0-flash",
       "prompt": "You are a helpful assistant",
       "temperature": 0.5,
       "contextLength": 4096,
       "includeProfileContext": true,
       "includeWorkspaceInstructions": true,
       "embeddingsProvider": "openai"
     },
     "messages": [
       { "role": "user", "content": "Create an ad for running shoes" }
     ],
     "customModelId": ""
   }
   ```
3. **Authentication:** Uses Supabase session cookies validated via `getServerProfile()` in [lib/server/server-chat-helpers.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/lib/server/server-chat-helpers.ts#L6-L38).
4. **Limitation:** The pipeline only passes raw chat history strings. It cannot transport structured advertisement metadata (headline, CTA, logo URLs, product image cutouts, layout preferences).

---

## 5. Gemini Advertising-Copy Generation

**Status:** `PARTIALLY IMPLEMENTED`

### Actual Source-Code Inspection:
* **API Route:** [app/api/chat/google/route.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/app/api/chat/google/route.ts#L61-L187)
* **Supported Models ([lib/models/llm/google-llm-list.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/lib/models/llm/google-llm-list.ts)):**
  * `gemini-2.0-flash` (Default)
  * `gemini-2.5-flash`
  * `gemini-2.5-pro`
  * `gemini-2.0-flash-lite`
* **Calling Mechanism:** Direct `fetch` to `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`.

### Current Limitations:
1. **Unstructured Output:** The route requests plain conversational text. It does not use `responseMimeType: "application/json"` or Gemini's `responseSchema`.
2. **No Ad Framework Prompting:** There is no system instruction enforcing advertising copy structure (Hook, Headline, Primary Text, Subtext, Call-to-Action, Pricing Badge, and Visual Background Prompt).
3. **No Validation:** The server reads `data?.candidates?.[0]?.content?.parts?.[0]?.text` and streams/returns plain text. It does not validate fields with Zod.

---

## 6. Stability AI Image Generation

**Status:** `PARTIALLY IMPLEMENTED`

### Actual Source-Code Inspection:
* **API Route:** [app/api/chat/stability/route.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/app/api/chat/stability/route.ts#L5-L62)
* **Endpoint Used:** `https://api.stability.ai/v2beta/stable-image/generate/ultra`
* **API Call Payload:**
  ```json
  {
    "prompt": "<last message content>",
    "output_format": "webp"
  }
  ```

### Current Limitations & Critical Gaps:
1. **Text-Only Prompt:** Takes `messages[messages.length - 1].content`. Ignores any previous context or uploaded files.
2. **No Reference Image / Image Conditioning:** Does not pass the user's product photo to Stability. Stability has no knowledge of what the user's product actually looks like.
3. **No Aspect Ratio Control:** Does not supply the `aspect_ratio` parameter (e.g. `"1:1"`, `"9:16"`, `"16:9"`), defaulting to 1:1.
4. **No Supabase Storage Upload:** Does not save the generated image to Supabase Storage. Instead, it embeds the raw base64 string directly in the chat message:
   ```ts
   const imageUrl = `data:image/webp;base64,${data.image}`
   return new Response(`Image generated successfully!\n\n![Generated Image](${imageUrl})`)
   ```
5. **No Composition:** Does not place product photos, brand logos, or text onto the image.

---

## 7. Supabase Storage and Database Persistence

**Status:** `PARTIALLY IMPLEMENTED`

### Existing Supabase Storage Buckets ([supabase/migrations/](file:///home/suraj-desai/Desktop/project2/chatbot-ui/supabase/migrations)):
1. `files` (Document retrieval & RAG)
2. `message_images` (Chat image attachments, 6MB limit)
3. `profile_images` (User avatar images)
4. `assistant_images` (Assistant icons)
5. `workspace_images` (Workspace icons)

### Existing Database Tables:
* `profiles`, `workspaces`, `folders`, `files`, `file_items`, `presets`, `assistants`, `chats`, `messages`, `prompts`, `collections`, `tools`.

### Critical Persistence Gaps:
* **No `advertisements` or `campaigns` table:** There is no database structure to store campaign metadata, generated copy, platform targets, layout templates, or final creative URLs.
* **No `ad_creatives` storage bucket:** There is no designated bucket with appropriate public/authenticated read policies for generated advertisement composites.
* **Database Bloating:** Base64 image strings stored inside `messages.content` inflate the PostgreSQL database and cause significant PostgREST query slowdowns.

---

## 8. Advertisement Composition & Editing Capabilities

**Status:** `NOT IMPLEMENTED`

An advertisement is **not** just an AI-generated image or a block of AI copy; it is a composite graphic containing:
1. High-resolution background visual.
2. Preserved product photo (often background-removed).
3. Brand logo.
4. Headline & Primary advertising copy.
5. Pricing badge / promotional offer.
6. Call-to-action button (e.g. "Shop Now", "50% Off Today").

### Current State in Codebase:
* **Composition Engine:** `None`.
* **Canvas Utilities:** [components/utility/drawing-canvas.tsx](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/utility/drawing-canvas.tsx) is only an interactive pen tool for drawing red annotations on chat attachments. It cannot perform graphic design composition.
* **Installed Libraries:** `package.json` contains no composition libraries (`canvas`, `html2canvas`, `fabric`, `konva`, or `sharp`).
* **Conclusion:** The application currently produces only conversational text or isolated standalone images. It cannot combine them into a finished advertisement.

---

## 9. Complete Workflow Status: Step-by-Step Breakdown

| Target Step | Existing Implementation | Exact Files Involved | Status | Gaps |
| :--- | :--- | :--- | :--- | :--- |
| **1. Product & Ad Input** | Chat textarea | `chat-input.tsx` | `NOT IMPLEMENTED` | No dedicated inputs for product name, features, offer, price, audience, or platform. |
| **2. Product Image & Logo Upload** | Attachment button | `use-select-file-handler.tsx` | `PARTIALLY IMPLEMENTED` | Stability model has `imageInput: false`, blocking image uploads. No logo upload slot. |
| **3. Gemini Copy Generation** | Chat completion route | `app/api/chat/google/route.ts` | `PARTIALLY IMPLEMENTED` | Returns unstructured conversational text; no JSON schema or ad copy taxonomy. |
| **4. Stability Visual Generation** | Stable Image Ultra route | `app/api/chat/stability/route.ts` | `PARTIALLY IMPLEMENTED` | Generates unconditioned text-to-image. Ignores product image, aspect ratio, and composition. |
| **5. Ad Composition** | None | N/A | `NOT IMPLEMENTED` | No engine to composite background, product photo, logo, typography, badges, and CTA. |
| **6. Preview & Adjustment** | Chat bubble markdown | `message.tsx`, `message-markdown.tsx` | `NOT IMPLEMENTED` | Only displays raw text or raw image in chat stream; no visual creative preview card. |
| **7. Export & Download** | Browser right-click | N/A | `NOT IMPLEMENTED` | No PNG/JPEG canvas export or download trigger. |
| **8. Save to History** | Generic chat history | `db/messages.ts`, `db/chats.ts` | `PARTIALLY IMPLEMENTED` | Saves as chat messages with heavy base64 strings; no campaign/creative asset management. |

---

## 10. Main Architectural Gaps

1. **Product Identity Preservation:**  
   Diffusion models cannot reproduce exact product geometry, labels, or textures from text prompts. The product image must be isolated (transparent PNG) and layered directly onto the AI-generated advertising background.
2. **Text & Pricing Accuracy:**  
   Diffusion models notoriously hallucinate spelling and text layout. All headlines, prices ($99), offers (20% OFF), and CTAs must be rendered as clean vector/typography layers in a composition engine, never left to the image generator.
3. **Logo Integrity:**  
   Brand logos must be preserved with exact pixel fidelity and transparent backgrounds, positioned via structured layout coordinates.
4. **Aspect Ratio & Platform Targeting:**  
   Marketers need standard banner sizes (Instagram Post 1080x1080, Story 1080x1920, Landscape Banner 1200x628). Stability AI supports `aspect_ratio: "1:1" | "9:16" | "16:9"`, but the existing route does not expose this.
5. **Decoupled Workflow Orchestration:**  
   Currently, Gemini and Stability are separate chat options. An advertisement requires a coordinated pipeline: User inputs $\rightarrow$ Gemini generates structured copy + visual prompt $\rightarrow$ Stability generates background visual $\rightarrow$ Compositor merges everything.

---

## 11. Security and Reliability Considerations

1. **API Keys:**
   * Gemini and Stability keys are retrieved via `getServerProfile()` in `lib/server/server-chat-helpers.ts` and fallback to server environment variables (`GOOGLE_GEMINI_API_KEY`, `STABILITY_API_KEY`).
   * Keys are never exposed to the client. This secure server-side pattern must be maintained.
2. **PostgreSQL Bloat:**
   * Saving full Base64 images directly into `messages.content` must be replaced with Supabase Storage file uploads that return clean CDN URLs.
3. **Stability Credit Consumption:**
   * Stability Ultra costs 8 credits per generation (~$0.08). The pipeline must prevent duplicate submissions and validate inputs before calling Stability.
4. **Timeout Handling:**
   * Image generation takes 4–12 seconds. Requests must use `AbortController` and appropriate Next.js edge/node timeout configurations.

---

## 12. Recommended Implementation Architecture

To deliver a production-grade advertisement generation experience without rewriting the core chat engine, we recommend introducing a **dedicated Advertisement Studio feature** within AdCraft AI:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   AdCraft AI Advertisement Studio                      │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Frontend: Dedicated Ad Generator Modal / Tab                         │
│    - Form: Product Name, Description, Pricing, Offer, Target Platform  │
│    - Uploaders: Product Photo (drag & drop), Brand Logo (PNG)          │
│    - Format Selector: Instagram (1:1), Story (9:16), Banner (16:9)     │
├────────────────────────────────────────────────────────────────────────┤
│ 2. Backend Orchestration API: POST /api/adcraft/generate               │
│    Step A: Call Gemini 2.0 Flash with responseSchema (Zod JSON)         │
│            -> Returns: headline, primaryText, cta, badge, visualPrompt  │
│    Step B: Call Stability Ultra with visualPrompt & aspect_ratio       │
│            -> Returns: high-res clean advertising background visual     │
│    Step C: Upload raw generated visual to Supabase Storage              │
│    Step D: Return structured ad package to frontend                     │
├────────────────────────────────────────────────────────────────────────┤
│ 3. Client-Side Composition & Rendering (HTML5 Canvas / Konva / SVG)    │
│    - Layer 0: Stability AI visual background                          │
│    - Layer 1: Product Image (centered / positioned with drop shadow)   │
│    - Layer 2: Brand Logo (top corner)                                  │
│    - Layer 3: Typography (Headline, Subhead, Price Badge, CTA Button)  │
│    - Live interactive editing: edit copy, change fonts, tweak colors   │
├────────────────────────────────────────────────────────────────────────┤
│ 4. Export & Persistence:                                               │
│    - Instant PNG / JPEG Download via canvas.toBlob()                   │
│    - "Save to Campaign History" -> uploads final composite to Supabase │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 13. Minimal Phased Implementation Plan

### Phase A — Backend Ad Generation Engine
* Create a dedicated API route: `app/api/adcraft/generate/route.ts`.
* Configure Gemini with a structured JSON schema:
  * `headline` (max 30 chars)
  * `primaryText` (max 90 chars)
  * `description` (max 60 chars)
  * `callToAction` (e.g. "Shop Now", "Claim Offer")
  * `badgeText` (e.g. "$99 Only", "50% OFF")
  * `visualPrompt` (describing a commercial background without text or logos)
* Enhance Stability AI integration to accept `aspect_ratio` and return a cleaned image URL uploaded to Supabase Storage.

### Phase B — Frontend Ad Creator Interface
* Build an `AdCreatorModal` or `AdStudio` component accessible from the sidebar/workspace.
* Clean input form:
  * Product Title, Details, Offer/Price, Platform, Tone.
  * Product Image upload slot & Brand Logo upload slot.
* Progress stepper showing real-time generation stages:
  1. *Analyzing product & crafting advertising copy...*
  2. *Synthesizing commercial visual backdrop...*
  3. *Compositing final advertisement...*

### Phase C — HTML5 Canvas Composition Layer
* Implement a lightweight, zero-dependency HTML5 Canvas rendering component:
  * Draws background visual according to selected aspect ratio (1:1, 9:16, 16:9).
  * Composites product photo with realistic shadows.
  * Draws brand logo.
  * Draws typography using theme fonts with high-contrast text backing.
  * Draws Call-To-Action button and price badge.
* Add live text editing: user can edit headline, price, or CTA and the canvas re-renders instantly.

### Phase D — Export, Persistence & History
* Add one-click "Download Ad (PNG)" button using `canvas.toDataURL("image/png")`.
* Save final creative to Supabase Storage (`ad_creatives` bucket).
* Record generation metadata to campaign history.

---

## 14. Exact Files Likely to Require Changes / New Files

### New Files to Create:
1. `app/api/adcraft/generate/route.ts` — Orchestrated backend endpoint (Gemini copy + Stability visual).
2. `components/adcraft/ad-creator-modal.tsx` — Main ad generation modal dialog.
3. `components/adcraft/ad-composer-canvas.tsx` — HTML5 Canvas compositor & interactive preview.
4. `components/adcraft/ad-form.tsx` — Form for product info, pricing, logo, and product photo.
5. `types/adcraft.ts` — TypeScript interfaces for AdCopy, AdRequest, and CreativeConfig.

### Existing Files to Update:
1. [lib/models/llm/stability-llm-list.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/lib/models/llm/stability-llm-list.ts) — Set `imageInput: true` and add aspect-ratio configurations.
2. [app/api/chat/stability/route.ts](file:///home/suraj-desai/Desktop/project2/chatbot-ui/app/api/chat/stability/route.ts) — Add support for `aspect_ratio` and Supabase Storage upload rather than raw inline base64 data.
3. [components/sidebar/sidebar-switcher.tsx](file:///home/suraj-desai/Desktop/project2/chatbot-ui/components/sidebar/sidebar-switcher.tsx) — Add "Ad Studio" navigation icon to trigger the ad creator.

---

## 15. Dependencies That Can Be Reused

* **`@google/generative-ai` / Google API**: Already installed and operational for Gemini 2.0/2.5.
* **Stability AI Ultra**: Already integrated and verified in `app/api/chat/stability/route.ts`.
* **Radix UI**: `@radix-ui/react-dialog`, `@radix-ui/react-tabs`, `@radix-ui/react-slider`, `@radix-ui/react-select` already installed for UI dialogs and sliders.
* **Lucide / Tabler Icons**: Already installed for iconography.
* **Native HTML5 Canvas 2D API**: Built directly into all modern web browsers — **no external heavy canvas dependency needed** for rendering text, badges, logos, and images.

---

## 16. Test and Acceptance Criteria

1. **Copy Generation Test:** Gemini returns valid JSON adhering to the ad schema with 100% of required fields.
2. **Visual Generation Test:** Stability AI receives a pure aesthetic background prompt and produces the visual in the requested aspect ratio (1:1, 9:16, 16:9).
3. **Product & Logo Fidelity Test:** The user's exact uploaded product image and brand logo are rendered without distortion or diffusion artifacts.
4. **Text & Price Accuracy Test:** Headline, pricing ($99), and CTA are rendered legibly with accurate spelling.
5. **Download Test:** Clicking "Download" generates a clean, full-resolution `.png` file matching the preview.
6. **No Chatbot Regression:** Standard conversational chat, OpenAI routes, and workspace navigation remain 100% unaffected.

---

## 17. Risks, Assumptions, and Unresolved Questions

1. **Product Image Cutouts:** If a user uploads a product photo with a cluttered background, should AdCraft AI composite it as a card/frame, or integrate background removal (e.g. Stability's `/v2beta/stable-image/edit/remove-background` or client-side canvas clipping)?
2. **Stability AI API Costs:** Stability Ultra costs 8 credits per generation (~$0.08). Stability Core or SD3.5 is cheaper (4–6 credits). User approval on model tier should be confirmed.
3. **Supabase Storage Quotas:** High-resolution advertising PNGs should be stored efficiently (WebP/PNG) with proper user ownership RLS policies.

---

### Audit Status
✅ **Audit Phase Complete.**  
❌ **No application code, routes, or database configurations were modified.**  
⏳ **Awaiting user approval before proceeding to Phase 1 implementation.**
