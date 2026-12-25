FROM php:8.3-apache
RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev ca-certificates \
    && docker-php-ext-install pdo_pgsql \
    && apt-get clean && rm -rf /var/lib/apt/lists/*
# The base PHP image includes cURL. Fail at build time if a required module is missing.
RUN php -r 'foreach (["pdo_pgsql","curl","session","fileinfo"] as $m) if (!extension_loaded($m)) exit(1);'
RUN printf '%s\n' 'post_max_size=8M' 'upload_max_filesize=6M' 'memory_limit=128M' 'display_errors=Off' 'log_errors=On' 'expose_php=Off' > /usr/local/etc/php/conf.d/ess.ini
ENV APP_ENV=production
WORKDIR /var/www/html
COPY index.html employee.html hr.html it.html ./
COPY assets/ ./assets/
COPY api/ ./api/
COPY apache-ess.conf /etc/apache2/conf-available/ess.conf
RUN a2enconf ess && chown -R root:root /var/www/html && chmod -R a+rX /var/www/html
# Railway can route to port 80. No filesystem writes for app data or sessions.
EXPOSE 80
