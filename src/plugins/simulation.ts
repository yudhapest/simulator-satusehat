import fp from "fastify-plugin";
import { env } from "../config/env";
import { RadiologyTestService } from "../services/simulator/dicom/radiologyTestService";
import { HistoryService } from "../services/simulator/history/historyService";
import { createSatuSehatTargets } from "../services/simulator/shared/satuSehatTarget";
import { SimulationService } from "../services/simulator/simulation/simulationService";
import type { StagingTarget } from "../services/simulator/shared/satuSehatTarget";
import { StagingDirectory } from "../services/simulator/staging/stagingDirectory";

declare module "fastify" {
  interface FastifyInstance {
    history: HistoryService;
    simulation: SimulationService;
    radiologyTest: RadiologyTestService;
    stagingDirectory: StagingDirectory;
    satusehat: {
      environment: "staging" | "production";
      /** true bila tombol Get bisa dipakai. */
      ready: boolean;
      /** true bila Kirim bisa dipakai. Selalu false untuk produksi. */
      canSend: boolean;
    };
  }
}

export default fp<{ staging?: StagingTarget | null }>(
  async (fastify, options) => {
    const { satusehat, dicom } = fastify.settings.current;
    const { directory, staging } =
      options.staging === undefined
        ? createSatuSehatTargets(satusehat, {
            patientIdentifier: env.SATUSEHAT_TEST_PATIENT_IDENTIFIER,
            practitionerIdentifier: env.SATUSEHAT_TEST_PRACTITIONER_IDENTIFIER,
          })
        : { directory: options.staging, staging: options.staging };

    const history = new HistoryService(env.HISTORY_FILE);
    fastify.addHook("onClose", async () => history.close());
    fastify.decorate("history", history);
    const simulation = new SimulationService(history, staging, {
      organizationId: directory?.organizationId,
    });
    fastify.decorate("simulation", simulation);
    fastify.decorate("radiologyTest", new RadiologyTestService(history, staging, dicom));

    const stagingDirectory = new StagingDirectory(directory);
    fastify.addHook("onClose", async () => stagingDirectory.close());
    fastify.decorate("stagingDirectory", stagingDirectory);
    fastify.decorate("satusehat", {
      environment: satusehat.environment,
      ready: directory !== null,
      canSend: staging !== null,
    });
  },
  { name: "simulation", dependencies: ["settings"] }
);
