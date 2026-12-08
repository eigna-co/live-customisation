# Event Studio (staff draft editor)

Open the existing staff route (`/?staff=1`) and sign in on a non-production
instance. Choose **Open Event Studio** next to the queue controls. The editor
does not send writes to Firebase, Airtable or SMS. The live order and stock
rules are unchanged.

- **Design**: add text, a logo/photo (PNG, JPEG or WebP), or a shape. Drag
  any layer, pull the corner to resize it, or enter exact values. Images retain
  aspect ratio when corner-resized unless Shift is held. Use the centre buttons
  or drag near the centre to snap to the guides. Arrow keys nudge a selected
  layer when focus is on the canvas. Pictures can be replaced in place.
- **Event setup**: draft the dates, availability switch, and named product
  variants with a colour and daily/total stock. Dates use the existing event's
  Singapore context. These are template settings only, not live stock.
- **Preview** hides editing handles. **Export template** saves the layout,
  settings and added images together. **Import** reopens that JSON. Local
  auto-save belongs to this browser only. Do not add customer data to a draft.
  If browser storage fills or is unavailable, export a copy before closing.

**Guest website** opens the existing customer screen components with sample data.
The default white palette can be adjusted using **Guest website colours**, across all six
screens without changing canvas layouts, product colours, or the live event.
For an older draft, **Apply white backgrounds** updates the guest surfaces and
all canvas backgrounds in one undoable change, while retaining text and accents. The
preview hides retired Nuvei branding, does not contact any integration, and treats
all orders as local examples.

Use the document outline to pick a page. Click within text to type directly, or use **Edit text**. Drag the outline
edge to move a layer, and drag a corner to resize it. The formatting toolbar changes font, size, bold,
italic, underline, alignment and colour. Use Ctrl/Cmd+Enter to finish editing or
Escape to cancel. If a text box is too small, **Fit text** reduces the font to
fit the box, or you can resize it yourself. Moving, adding or changing canvas layers connects the design
to the corresponding guest preview automatically. **Page settings** can switch
the original layout back on without discarding the design.

On Welcome, the designed button works as Start; a native button is shown if the
design does not have one. For the other built-in steps, the design sits above
the existing, working guest controls. The operational steps keep their required
order. Extra design pages can be viewed from the preview page strip. Saving or
exporting this draft does not change the live website.

The design draft includes six starter pages that follow the existing event route:
Welcome, Details, Choose gift, Personalise, Collection ticket and Done. Use
**Previous** and **Next** in design or preview, or jump from the page strip.
Under **Page settings**, rename, duplicate, reorder or remove a page. Export
stores the whole sequence and guest-design switches. Older single-page exports import as the first page,
with the remaining starter pages added. Previews run locally:
the form interactions use sample data and never create real orders. The draft
has no publish action or shared store. A later staging integration can
connect a published, versioned template to the existing customer route and
validate event-scoped stock, availability and permissions on the server.

## Verify locally
- `npm install`, `npm test`, `npm run build:firebase`.
- `node scripts/build-template-preview.mjs` creates an offline HTML file in
  `template-preview`, separate from the hosting output.
  **Do not deploy the offline preview**; it intentionally needs no sign-in.
- To rehearse the real staff route, serve the built files with a mocked or
  isolated staff API. Never use a live order when testing this editor.

## Use a reviewed design on the guest site

**Edit website** and **Guest website** use the same guest layout and artwork
renderer as the hosted application. In the editor, click highlighted native
copy to update it, or select and drag a design layer on the real page. The
form controls, step order, order ticket and server validation are protected.

Export a reviewed draft. On a staging checkout, run:

```sh
node scripts/prepare-site-template.mjs event-template.json src/published-site.json
npm run build:firebase
```

The preview and the hosted build then read the same visual snapshot. This
command does not publish anything. The resulting snapshot is for the actual
guest screens only. Event dates in the snapshot are display copy; stock,
eligibility and opening hours remain controlled by the existing server
settings. Extra pages are preview-only and do not interrupt required steps.
To roll back the look, restore the previous snapshot, or use `null` for the
original site, and rebuild. Deploy only after staging verification and
approval for the intended event.


### Backgrounds and wallpaper
Open **Background & wallpaper** and choose **All pages** or **This page**.
White is still the starting background. Choose a preset, or upload an image.
Use the fit, position and white overlay settings to keep copy readable and
check the result in both device modes. A per-page choice overrides the site
background; **Use site background** restores inheritance. Wallpaper saves with
the template and is rendered by the same guest build. It does not publish
anything automatically.

### Event products
Open **Pick your gift** in the editor, or use **Event setup → Manage gifts**.
Use **+ Add gift** and **−** to manage rows. Edit each gift’s name, code and
stock limits in the table; open **Details** for its photo, description and
personalisation method. The minus button is undoable. **Preview gift choices** tests
the cards and lets you select a gift to check its photo on the personalisation
page. New templates start with an unbranded sample instead of the old adaptor.
A starter product-image layer follows the selected gift; pictures you add as
independent layers don't change when you select another gift.

The preview uses sample placement, not production engraving coordinates.
Product drafts travel in the template export, but the visual hosting export
does not change the live inventory or production configuration. For a real
event, map approved products, product photos and personalisation rules into
the event's operational config before publishing.

### Edit the parts already on a page
Use **This page colour** or **This page wallpaper** to change a whole screen
without affecting the others. In the page itself, select **Edit** next to a
built-in section: change its background, upload a wallpaper for that section,
adjust padding and corners, or move it within its layout group. The optional
social/contact block can be hidden. Select outlined copy to edit the wording,
colour, lettering size, alignment and position. Choose **Review order screen**
on the Personalise page to edit the review form. Select **Edit [gift name]** on
a gift card to open its row details, including the photo backdrop, crop and
order. Required controls, live order references and stock enforcement are
not editable design elements.

The banner shows when edits have saved in the current browser. For a backup,
moving to another device, or upgrading a downloaded HTML preview, export the
template JSON and import it in the other copy. Backup and import include
wallpapers, colours, text styling, section layouts, images and gift drafts.
If browser storage is full, export before closing. Neither autosave nor export
publishes the site.

### Send custom guest answers to Airtable
On **Details**, use **+ Add field**, enter the guest question and the name of
a dedicated Airtable text column, and mark it required if applicable. Do not
use an existing operational column such as Status or Email. Open **Guest
website** to fill in a sample answer and check it on **Review order**. Sample
answers are never saved in the design draft or sent to Airtable.

For staging, use a separate Airtable base and confirm the named text columns
exist. Export the template and prepare a candidate event config without
overwriting the source config:

```sh
node scripts/prepare-detail-fields.mjs event-template.json staging-event.json reviewed-staging-event.json
```

Apply the reviewed config to both frontend and Firebase on the isolated
test event. The server accepts only mapped fields and attaches the answers
to new Airtable records. The optional field removed from a later template is
omitted on future orders. Nothing drops or creates Airtable columns or edits
old answers. The four base guest fields still drive the existing flow. Keep
SMS disabled and do not run rehearsals against the live Airtable base.

### Generate Airtable fields in a test base

**Design → Text** adds decorative text only. **Details → Add field** adds an
answer input. Leave **Airtable text column** blank to generate it from the
question (for example, “Which team?” becomes “Guest - Which team”). An
explicit name overrides the generated name on the first setup. Later edits
to the wording reuse a previously generated column by stable question ID.
Removing a question never removes an Airtable column or historical answer.

Run the additive setup against explicitly configured test credentials:
```sh
node scripts/sync-staging-airtable.mjs template.json staging-event.json reviewed-staging.json
node scripts/sync-staging-airtable.mjs template.json staging-event.json reviewed-staging.json --apply
```
Set `STAGING_AIRTABLE_BASE`, `STAGING_AIRTABLE_TABLE` and `STAGING_AIRTABLE_TOKEN`
using a staging-only token with schema read/write and Airtable Creator
permission. The first command is read-only. The second creates only missing
text fields and writes a reviewed local configuration. On the isolated
Firebase instance use `AIRTABLE_BASE`, `AIRTABLE_TABLE` and `AIRTABLE_TOKEN` for
the same test target, and keep SMS disabled. The mirror refuses mismatched
targets. Use a separate token for setup and order writes where practical.

Gifts stay in a single **Gift** column on each order. Add and preview them
in Event Studio; before testing checkout, approve the new product (image,
equipment-compatible personalisation settings, name and stock) in the event
config. Approved gifts fill the text field on the first order. For a single
select, Airtable adds a missing choice when the first confirmed order is
mirrored with conversion enabled and the test token has Creator permission.
Setup neither writes dummy orders nor edits existing choices. It reports
unapproved gifts without treating them as live stock. Use `airtableGiftValue`
on an approved product to match a pre-existing choice's exact spelling.

The reviewed staging output includes only approved, in-stock gifts from the
draft. The planned caps cannot exceed approved quantities. A removed gift
will not be offered to new guests in that build, but its Airtable choices,
orders and historical values are intentionally left alone.

### Edit the field where guests see it

In **Edit website → Details**, select a field label on the canvas. The
inspector saves the label and its Airtable destination together. Existing
optional questions can switch to another text column for future answers.
For built-in contact fields, a custom column is filled **in addition to**
the original column the workflow depends on. For example, “WhatsApp
number” can populate **Event WhatsApp**, while **Phone** still works for
collection messages. The phone number remains a valid phone number and
email remains the unique claim contact. To replace Company with a
different question, hide Company and add that question as a separate input.
**Restore Company field** is available on the Details page. Previously saved
Airtable records and columns are not changed. Use the staging Airtable setup
above to review and apply new mappings.

### Ask different questions for different gifts
In **Choose gift → Details**, open the gift. Under **What guests fill in for
this gift**, set the main input wording and example, and use **Add gift
question** for additional fields. You can set an Airtable column for each
question or leave it blank to generate one at staging setup. Use **Preview
this gift’s form** to try the exact questions without creating an order.
The same common questions from Details still apply to all gifts.

On an approved staging event, only questions for the chosen gift are
validated and sent to Airtable. Extra answers are included in order review
and in the order’s mapped columns. The primary personalisation value still
uses **Decoration** and the approved gift’s production rules. Switching
gifts clears answers to the previous gift’s questions. Neither the editor
nor setup deletes old answers or Airtable columns.

### Position the engraving on the uploaded picture
Open **Choose gift → Details → Engraving position**. Upload or replace the
product photo, then drag the sample text, click a spot, or enter Across and
Down percentages. Use **Centre engraving** or adjust the size and rotation.
The settings stay with that gift; replacing its photo retains its relative
position, so verify the result again. **Preview this gift’s form** shows the
same placement with the guest’s text. Export and re-import preserve the
setting. Staging setup carries the approved preview values over. These are
preview coordinates on a photo, not live machine coordinates or a validated
production file.
