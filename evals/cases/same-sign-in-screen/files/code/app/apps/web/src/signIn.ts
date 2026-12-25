import { icons } from "./icons.ts";

export const signIn = () => `<main class="sign-in">
	<img src="../../assets/harbor.svg" alt="">
	<a class="go" href="/auth/start" aria-label="Sign in">${icons.arrow}</a>
</main>`;
