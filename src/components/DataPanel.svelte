<script lang="ts">
  import { app, openActivity, removeActivity, updateActivity } from '../lib/state.svelte.ts';
  import { sportLabel, type Sport } from '../lib/activity.ts';
  import { STAT_KEYS, statLabel, statValue } from '../lib/stats.ts';
  import { ACTIVITY_ACCEPT, pickFiles } from '../lib/files.ts';
  import { t } from '../lib/i18n.ts';
  import Icon from './Icon.svelte';
  import StravaSection from './StravaSection.svelte';

  const SPORTS: Sport[] = ['hike', 'run', 'ride', 'gravel', 'mtb', 'walk', 'ski', 'skitour', 'climb', 'swim', 'dive', 'other'];
  const a = $derived(app.activity);
  const values = $derived(a ? STAT_KEYS.map((k) => ({ k, v: statValue(k, a) })).filter((x) => x.v !== null) : []);

  async function load() {
    const [file] = await pickFiles(ACTIVITY_ACCEPT);
    if (file) await openActivity(file);
  }
</script>

<!-- once connected, Strava is the quickest way, so it comes first -->
{#if app.strava?.tokens}<StravaSection />{/if}

<section>
  <button type="button" class={[app.strava?.tokens ? 'secondary' : 'primary', 'wide']} onclick={load} disabled={app.busy}><Icon name="file" /> {t.loadActivity}</button>
  {#each t.activityHelp as line (line)}
    <p class="hint">{line}</p>
  {/each}
</section>

{#if !app.strava?.tokens}<StravaSection />{/if}

{#if a}
  <section>
    <label class="field">{t.name}
      <input value={a.name} onchange={(e) => updateActivity({ name: e.currentTarget.value })} />
    </label>
    <label class="field">{t.sport}
      <select value={a.sport} onchange={(e) => updateActivity({ sport: e.currentTarget.value as Sport })}>
        {#each SPORTS as s (s)}<option value={s}>{sportLabel(s)}</option>{/each}
      </select>
    </label>
    <h3>{a.strava ? t.stravaValues : t.fileValues} <small>{t.points(a.samples.length)}</small></h3>
    {#if a.strava}
      <p class="hint">
        {#if a.strava.device}{`${a.strava.device} · `}{/if}<a href="https://www.strava.com/activities/{a.strava.id}" target="_blank" rel="noopener noreferrer">{t.stravaView}</a>
      </p>
    {/if}
    <dl class="values">
      {#each values as x (x.k)}
        <dt>{statLabel(x.k)}</dt>
        <dd>{x.v}</dd>
      {/each}
    </dl>
    <button type="button" class="secondary danger" onclick={removeActivity}><Icon name="trash" size={18} /> {t.removeActivity}</button>
  </section>
{/if}

<p class="hint">{t.privacy}</p>
