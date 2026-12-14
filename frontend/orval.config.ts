import { defineConfig } from "orval"

export default defineConfig({
  drivesense: {
    input: "../docs/api/openapi.yaml",
    output: {
      mode: "tags-split",
      target: "./src/api/generated/api.ts",
      schemas: "./src/api/generated/model",
      client: "react-query",
      httpClient: "fetch",
      baseUrl: "/api/v1",
      override: {
        fetch: {
          includeHttpResponseReturnType: false,
        },
        mutator: {
          path: "./src/api/mutator.ts",
          name: "apiFetch",
        },
      },
    },
  },
})
