import { createRequire } from "node:module";
import type { Socket } from "node:net";
import type * as Dimse from "dcmjs-dimse";

const dimse = createRequire(import.meta.url)("dcmjs-dimse") as typeof Dimse;
const { Scp, Server, constants, responses } = dimse;
const { PresentationContextResult, Status, TransferSyntax } = constants;

export interface StoredImage {
  AccessionNumber: string;
  PatientID: string;
  Modality: string;
  Rows: number;
}

/** DICOM Router tiruan di komputer ini: hanya menerima AE title "SIMULATOR". */
export async function startFakePacs(port: number) {
  const images: StoredImage[] = [];

  class FakePacs extends Scp {
    constructor(socket: Socket, options: object) {
      super(socket, options);
    }
    override associationRequested(association: Dimse.association.Association) {
      if (association.getCallingAeTitle() !== "SIMULATOR") {
        const { RejectReason, RejectResult, RejectSource } = constants;
        this.sendAssociationReject(
          RejectResult.Permanent,
          RejectSource.ServiceUser,
          RejectReason.CallingAeNotRecognized
        );
        return;
      }
      for (const { id } of association.getPresentationContexts()) {
        association
          .getPresentationContext(id)
          .setResult(PresentationContextResult.Accept, TransferSyntax.ExplicitVRLittleEndian);
      }
      this.sendAssociationAccept();
    }
    override cEchoRequest(
      request: Dimse.requests.CEchoRequest,
      callback: (response: Dimse.responses.CEchoResponse) => void
    ) {
      const response = responses.CEchoResponse.fromRequest(request);
      response.setStatus(Status.Success);
      callback(response);
    }
    override cStoreRequest(
      request: Dimse.requests.CStoreRequest,
      callback: (response: Dimse.responses.CStoreResponse) => void
    ) {
      images.push(request.getDataset()?.getElements() as unknown as StoredImage);
      const response = responses.CStoreResponse.fromRequest(request);
      response.setStatus(Status.Success);
      callback(response);
    }
    override associationReleaseRequested() {
      this.sendAssociationReleaseResponse();
    }
  }

  const server = new Server(FakePacs as never);
  server.listen(port);
  await new Promise((resolve) => setTimeout(resolve, 100));
  return { images, close: () => server.close() };
}
