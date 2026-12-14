#pragma once

#include "esp_err.h"
#include <stdbool.h>
#include <stddef.h>

bool time_sync_get_iso8601_utc(char *buf, size_t buf_len);
esp_err_t time_sync_init(void);