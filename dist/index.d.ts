import { Flows as CoreFlows } from './core';
export * from './core';
/**
 * Node entry: the core engine plus `registerFolder`.
 * Browser code should import from '@codeinkit/flows/core' and use `registerModules`.
 */
export declare class Flows extends CoreFlows {
    /**
     * register all flows in a folder
     */
    registerFolder(folder: string): Promise<void>;
    private _registerFolder;
}
