// Model Viewer 4.4.0 Apache-2.0; exact v034 error path. Fixture only.
const $triggerLoad="load",$arButtonContainer="button",$onARButtonContainerClick="click",$renderer="renderer",$scene="scene",$selectARMode="select";
const console={warn(){},error(){}};
export async function enterARWithWebXR() {
            await this[$triggerLoad]();
            try {
                this[$arButtonContainer].removeEventListener('click', this[$onARButtonContainerClick]);
                const { arRenderer } = this[$renderer];
                arRenderer.placeOnWall = this.arPlacement === 'wall';
                await arRenderer.present(this[$scene], this.xrEnvironment);
            }
            catch (error) {
                console.warn('Error while trying to present in AR with WebXR');
                console.error(error);
                await this[$renderer].arRenderer.stopPresenting();
                // OT: keep retries explicit; denial is not a permanent capability failure.
                this.dispatchEvent(new CustomEvent('ar-status', { detail: { status: 'failed' } }));
            }
            finally {
                this[$selectARMode]();
            }
        }
