<script lang="ts">
  import { app, connectStrava, disconnectStrava, loadStravaActivity, loadStravaLatest, loadStravaList } from '../lib/state.svelte.ts';
  import { sportLabel } from '../lib/activity.ts';
  import { date, number } from '../lib/format.ts';
  import { stravaSport } from '../lib/strava.ts';
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';

  const connected = $derived(!!app.strava?.tokens);
  let clientId = $state(app.strava?.clientId ?? '');
  let secret = $state(app.strava?.clientSecret ?? '');
  let readAll = $state(app.strava?.readAll ?? false);

  async function forget() {
    if (!confirm(t.stravaForgetConfirm)) return;
    await disconnectStrava(true);
    clientId = secret = '';
    readAll = false;
  }
</script>

<section>
  {#if connected}
    <h3>Strava <small>{t.stravaConnected}</small></h3>
    <button type="button" class="primary wide" onclick={loadStravaLatest} disabled={app.busy}><Icon name="download" /> {t.stravaLatest}</button>
    <button type="button" class="secondary wide" onclick={loadStravaList} disabled={app.busy}>{app.stravaRecent ? t.stravaReload : t.stravaChoose}</button>
    {#if app.stravaRecent}
      <ul class="activity-list">
        {#each app.stravaRecent as s (s.id)}
          <li>
            <button type="button" class:on={app.activity?.strava?.id === s.id} onclick={() => loadStravaActivity(s)} disabled={app.busy}>
              <strong>{s.name}</strong>
              <small>{date(Date.parse(s.start_date))} · {sportLabel(stravaSport(s))}{s.distance ? ` · ${number(s.distance / 1000, 1)} km` : ''}</small>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="row">
      <button type="button" class="link" onclick={() => disconnectStrava()} disabled={app.busy}>{t.stravaDisconnect}</button>
      <button type="button" class="link" onclick={forget} disabled={app.busy}>{t.stravaForget}</button>
    </div>
  {:else}
    <details open={!!app.strava}>
      <summary>{t.stravaConnectTitle}</summary>
      <div class="details-body">
        <ol class="hint">
          {#each t.stravaSteps(location.hostname) as step (step)}
            <li>{step}</li>
          {/each}
        </ol>
        <a class="link" href="https://www.strava.com/settings/api" target="_blank" rel="noopener noreferrer">{t.stravaSettingsLink}</a>
        <label class="field">{t.stravaClientId}
          <input type="text" inputmode="numeric" autocomplete="off" bind:value={clientId} />
        </label>
        <label class="field">{t.stravaClientSecret}
          <input type="password" autocomplete="off" bind:value={secret} />
        </label>
        <label class="check"><input type="checkbox" bind:checked={readAll} /> {t.stravaPrivate}</label>
        <p class="hint">{t.stravaPrivateHint}</p>
        <p class="hint">{t.stravaStored}</p>
        <button type="button" class="primary wide" onclick={() => connectStrava(clientId, secret, readAll)} disabled={app.busy || !clientId.trim() || !secret.trim()}>
          {t.stravaConnect}
        </button>
        {#if app.strava}
          <button type="button" class="link" onclick={forget} disabled={app.busy}>{t.stravaForget}</button>
        {/if}
      </div>
    </details>
  {/if}
</section>
