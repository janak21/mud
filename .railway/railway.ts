import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "mud";
export default defineRailway(() => {
  const mud = service("mud", {
    build: { buildEnvironment: "V3", builder: "DOCKERFILE", dockerfilePath: "app/Dockerfile" },
    healthcheck: "/login",
    healthcheckTimeout: 120,
    replicas: { "asia-southeast1-eqsg3a": 1 },
  });

  return project("mud", {
    variables: { managed: false },
    resources: [mud],
  });
});
