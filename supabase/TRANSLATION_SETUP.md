# Live app translation setup

The signed-in banking app translates visible page text and common accessibility
labels at runtime. Translations are cached in the browser. The language menu
loads every language returned by Google Cloud Translation.

## Google Cloud

1. Select or create a Google Cloud project.
2. Enable the Cloud Translation API and enable billing for the project.
3. Create an API key, restrict it to the Cloud Translation API, and keep it out
   of the frontend and repository.
4. Set suitable request quotas and billing alerts for the project.

Cloud Translation Basic (v2) accepts API keys. Google Cloud requires billing to
be enabled for Cloud Translation, and usage is billed to the selected project.

## Supabase

Add the API key as an Edge Function secret:

```powershell
npx supabase secrets set GOOGLE_TRANSLATE_API_KEY=YOUR_GOOGLE_API_KEY
```

Then deploy the function to the linked Supabase project:

```powershell
npx supabase functions deploy translate
```

For local development, put `GOOGLE_TRANSLATE_API_KEY=...` in
`supabase/functions/.env` and run the function with that env file. Keep that
file out of source control.

The Edge Function requires a signed-in Supabase user. It sends batches of app
text to Google and keeps the Google key server-side. Google Cloud usage limits
and billing should be configured on the Google project.
