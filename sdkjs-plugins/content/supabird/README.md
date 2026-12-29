# SupaBird panel for the document editor

You wrote something in ONLYOFFICE and want it on your social networks. This panel hands the text over to
[SupaBird](https://supabird.io), where it waits as a draft or goes out at the time you set.

The plugin itself has no price. The service behind it does: SupaBird is a subscription that starts with a trial.

## Using it

Open **Plugins** and press **SupaBird**. A panel appears on the right. The first time, it asks for an API key, which
SupaBird shows under **Profile** in **API & Apps**.

The panel then reads your document. If you selected a passage it takes that, otherwise everything. **Read again**
repeats this after you select something else. You can rewrite the text in the panel; the document stays as it is.

| You want | Do this |
| :--- | :--- |
| A thread | Press **Cut into a thread**, shown when the text is too long for a network you ticked. It cuts after paragraphs and sentences where possible, into 25 posts at most. |
| A picture | Click the picture in the document, then **Read again**. One picture, under 15 MB. |
| To decide later | Leave **Keep it as a draft** on. It always starts there. |
| It published | Choose **Use my next open slot** or **Post at a set time**. |

The networks you can tick are the ones connected in SupaBird: X, Bluesky, Threads, Instagram, TikTok, LinkedIn or
Facebook Pages.

## Good to know

- It needs the document editor 8.3.0 or newer. It was tried on Document Server 10.0.0, in light and dark themes.
- Bold, colours and other formatting are lost, because the networks take plain text.
- TikTok wants extra answers before a post is scheduled, so from here it only gets drafts.
- Instagram doesn't schedule a post without a picture.
- The panel speaks English only.

## What leaves your computer

Only `api.supabird.io` is contacted:

| When | What is sent |
| :--- | :--- |
| The panel opens | Your API key, to look up your account and its networks |
| You press the send button | The text and picture in the panel, the networks and the time |

The plugin measures nothing about you. Your key is stored by the browser under the web address the plugin comes from.
Plugins from the same address share that storage and could read it. **Sign out** deletes the key here; in SupaBird you
can cancel it for good.

SupaBird handles what it receives under its [terms](https://supabird.io/terms) and
[privacy policy](https://supabird.io/privacy).

## Licence and what is included

[MIT](LICENSE), with no third-party code. The contribution is only this plugin's code, texts, screenshots and feather
icon. The SupaBird name, logo, service, API and API documentation are not part of it.
