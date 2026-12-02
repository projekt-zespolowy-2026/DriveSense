#pragma once

#include "esp_err.h"

#define STORAGE_BASE_PATH       "/storage"
#define STORAGE_PARTITION_LABEL "storage"

/* Mounts the LittleFS partition at STORAGE_BASE_PATH (formats on first boot). */
esp_err_t storage_init(void);

/* Finds the first *.json file in STORAGE_BASE_PATH and returns a heap-allocated
 * null-terminated string (caller must free()), or NULL on failure. */
char *storage_read_first_json(void);
