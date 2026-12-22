package gg.cshighlite.config;

import gg.cshighlite.user.UserService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.core.oidc.endpoint.OidcParameterNames;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.logout.HttpStatusReturningLogoutSuccessHandler;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.util.matcher.AntPathRequestMatcher;

@Slf4j
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private static final String PAYME_CALLBACK = "/api/payments/payme";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http,
                                            ClientRegistrationRepository registrations,
                                            UserService userService,
                                            AppProperties props) throws Exception {
        // FACEIT login uses PKCE on top of the client secret, and needs redirect_popup=true
        // because we open it as a full-page redirect rather than a popup.
        // FACEIT doesn't return the OIDC nonce correctly in its id_token, so we don't send one
        // (Spring then skips the nonce check; state + PKCE still protect the login).
        var resolver = new DefaultOAuth2AuthorizationRequestResolver(registrations, "/oauth2/authorization");
        resolver.setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce()
                .andThen(builder -> builder
                        .additionalParameters(params -> {
                            params.put("redirect_popup", "true");
                            params.remove(OidcParameterNames.NONCE);
                        })
                        .attributes(attrs -> attrs.remove(OidcParameterNames.NONCE))));

        http
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/actuator/health", "/api/csrf", "/error").permitAll()
                // Payme's server calls this; it signs in with its own Basic key (checked in PaymeController).
                .requestMatchers(PAYME_CALLBACK).permitAll()
                // Click's servers call these two; every call is signed (checked in ClickService).
                .requestMatchers(gg.cshighlite.payment.ClickController.CALLBACKS).permitAll()
                // Price and "is Payme on" for the landing page, also before sign-in.
                .requestMatchers("/api/payments/config").permitAll()
                // Website visit counting (StatsController), also before sign-in.
                .requestMatchers(gg.cshighlite.stats.StatsController.VISIT).permitAll()
                // Telegram's servers call this; checked with the webhook secret (TelegramController).
                .requestMatchers(gg.cshighlite.telegram.TelegramController.WEBHOOK).permitAll()
                .anyRequest().authenticated())
            .oauth2Login(login -> login
                .authorizationEndpoint(ep -> ep.authorizationRequestResolver(resolver))
                .successHandler((request, response, authentication) -> {
                    userService.onLogin((OAuth2User) authentication.getPrincipal());
                    response.sendRedirect(props.frontendUrl() + "/matches");
                })
                .failureHandler((request, response, ex) -> {
                    log.warn("FACEIT login failed: {}", ex.getMessage(), ex);
                    response.sendRedirect(props.frontendUrl() + "/signin?error");
                }))
            // API calls get 401 instead of a redirect to the login page.
            .exceptionHandling(ex -> ex.defaultAuthenticationEntryPointFor(
                new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED),
                new AntPathRequestMatcher("/api/**")))
            .logout(logout -> logout
                .logoutUrl("/api/logout")
                .logoutSuccessHandler(new HttpStatusReturningLogoutSuccessHandler()))
            // The frontend reads the XSRF-TOKEN cookie and sends it back as the X-XSRF-TOKEN header.
            .csrf(csrf -> csrf
                .ignoringRequestMatchers(PAYME_CALLBACK, gg.cshighlite.payment.ClickController.CALLBACKS, gg.cshighlite.stats.StatsController.VISIT,
                        gg.cshighlite.telegram.TelegramController.WEBHOOK)
                .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler()));

        return http.build();
    }
}
