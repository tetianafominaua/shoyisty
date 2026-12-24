<script lang="ts">
	import { planner } from '#lib/stores/planner.svelte';
	import { t } from '#lib/i18n/translations';
</script>

{#if planner.toastMessage}
	<div class="toast-wrapper animate-slide-up" role="status" aria-live="polite">
		<div class="toast-card">
			<span class="toast-text">{planner.toastMessage}</span>
			{#if planner.toastUndo}
				<button class="toast-undo" onclick={planner.toastUndo} data-testid="toast-undo-btn">
					{t('toast.undo', planner.locale)}
				</button>
			{/if}
		</div>
	</div>
{/if}

<style>
	.toast-wrapper {
		position: fixed;
		/* Над нижньою навігацією: «Повернути» видно 10 секунд, і вкладки мають лишатися доступними */
		bottom: calc(76px + env(safe-area-inset-bottom, 0px));
		/* Не через transform: його перезаписує анімація появи, і сповіщення тікає за край екрана */
		inset-inline: 0;
		margin-inline: auto;
		z-index: 100;
		pointer-events: none;
		width: 90%;
		max-width: 420px;
	}

	.toast-card {
		background: #182620;
		color: #ffffff;
		padding: 12px 20px;
		border-radius: var(--radius-full);
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
		text-align: center;
		font-size: 13px;
		font-weight: 700;
		border: 1px solid rgba(255, 255, 255, 0.15);
		letter-spacing: 0.01em;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
	}

	.toast-undo {
		pointer-events: auto;
		flex-shrink: 0;
		min-height: 44px;
		padding: 0 14px;
		border: 1px solid rgba(255, 255, 255, 0.5);
		border-radius: var(--radius-full);
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
</style>
