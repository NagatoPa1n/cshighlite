package gg.cshighlite.config;

import org.springframework.amqp.core.Queue;
import org.springframework.amqp.support.converter.Jackson2JsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Queues shared with the Go parser and the Windows render workers.
 * All messages are JSON.
 */
@Configuration
public class RabbitConfig {

    public static final String PARSE_JOBS = "parse.jobs";
    public static final String PARSE_RESULTS = "parse.results";
    public static final String RENDER_JOBS = "render.jobs";
    public static final String RENDER_EVENTS = "render.events";
    public static final String RENDER_LINKS = "render.links";

    @Bean Queue parseJobs() { return new Queue(PARSE_JOBS, true); }
    @Bean Queue parseResults() { return new Queue(PARSE_RESULTS, true); }
    @Bean Queue renderJobs() { return new Queue(RENDER_JOBS, true); }
    @Bean Queue renderEvents() { return new Queue(RENDER_EVENTS, true); }
    @Bean Queue renderLinks() { return new Queue(RENDER_LINKS, true); }

    @Bean
    MessageConverter jsonMessageConverter(ObjectMapper objectMapper) {
        return new Jackson2JsonMessageConverter(objectMapper);
    }
}
