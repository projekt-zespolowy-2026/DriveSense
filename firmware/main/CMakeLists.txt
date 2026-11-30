idf_component_register(SRCS "main.c" "storage.c"
                       EMBED_TXTFILES "../data/trip.json"
                       PRIV_REQUIRES spi_flash
                       INCLUDE_DIRS ".")
